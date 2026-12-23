import { db } from "@superset/db/client";
import {
	automations,
	chatsAgents,
	chatsGroups,
	chatsMessages,
	chatsQuestions,
	chatsTasks,
	chatsThreads,
	chatsTurns,
	tasks,
	users,
} from "@superset/db/schema";
import type { ThreadActions } from "@superset/dev-runtime/chatTools";
import {
	type DevThread,
	type SentToThread,
	type StoppedThread,
	THREAD_STATES,
	type ThreadList,
	type ThreadMessages,
	type ThreadState,
} from "@superset/dev-runtime/threads";
import {
	and,
	between,
	count,
	desc,
	eq,
	exists,
	gt,
	inArray,
	isNull,
	like,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { isUniqueViolation } from "../../../utils/unique-violation";
import { idRange } from "../../devAutomations/ownTriggers/utils/ownScope";
import {
	invalid,
	pageOf,
	parse,
	refused,
} from "../../devAutomations/ownTriggers/utils/refusals";
import { backgroundHost } from "../../turns/background-host";
import { devText } from "../../turns/box-api";
import type { BoxClaims } from "../../turns/box-auth";
import {
	chatForDev,
	enqueueTurn,
	stopTurnsIn,
	type TurnDeps,
	turnFlags,
} from "../../turns/engine";
import { STALE_TURN_MS } from "../../turns/flow";
import { helperTasks, withHelpers } from "../../turns/helper-tasks";
import {
	mentionableDevs,
	type RosterDev,
	writeMentionTokens,
} from "../../turns/roster";
import { messageView, toQuestion, toUser } from "../../views";
import { threadsOn } from "../flag";
import { inPlace, type Place, publishIn } from "../place";
import { threadLink } from "../threadLink";
import {
	announceThread,
	devOfThread,
	openThread,
	readThread as readUpTo,
	type ThreadRow,
	taskNotDeleted,
	titleFrom,
	touchThread,
	unanswered,
} from "../threads";

type MessageRow = typeof chatsMessages.$inferSelect;

/** How many threads one turn starts. */
export const STARTS_MAX = 5;

/** The turns a person's words started. A notice or an event carries others' text, which must not start or stop work elsewhere. */
const PERSON_STARTED: ReadonlySet<string> = new Set(["message", "answer"]);

const listQuery = z.object({
	...pageOf(25),
	status: z
		.enum(THREAD_STATES, {
			error: `status is ${THREAD_STATES.join(", ")}`,
		})
		.optional(),
});
const readQuery = z.object({ limit: pageOf(20).limit });

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

const onFor = (deps: Pick<TurnDeps, "flags">, organizationId: string) =>
	threadsOn(deps.flags ?? turnFlags, organizationId);

/** Whether a turn is offered the `threads` tool: one of the main conversation, where threads are on. Another Dev's question has no chat tools. */
export async function controlsThreads(
	deps: Pick<TurnDeps, "flags">,
	turn: Place & { parentTurnId: string | null },
): Promise<boolean> {
	if (turn.threadId !== null || turn.parentTurnId !== null) return false;
	const [group] = await db
		.select({ organizationId: chatsGroups.organizationId })
		.from(chatsGroups)
		.where(eq(chatsGroups.id, turn.groupId));
	return group !== undefined && onFor(deps, group.organizationId);
}

/** The turn that acts, when it may: one of a main conversation, and for a change one a person started that still runs. */
async function controllingTurn(
	deps: Pick<TurnDeps, "flags">,
	claims: BoxClaims,
	{ changes }: { changes: boolean },
) {
	const [turn] = await db
		.select({
			threadId: chatsTurns.threadId,
			parentTurnId: chatsTurns.parentTurnId,
			startedBy: chatsTurns.startedBy,
			status: chatsTurns.status,
			superseded: chatsTurns.superseded,
			organizationId: chatsGroups.organizationId,
			kind: chatsGroups.kind,
		})
		.from(chatsTurns)
		.innerJoin(chatsGroups, eq(chatsGroups.id, chatsTurns.groupId))
		.where(
			and(
				eq(chatsTurns.id, claims.turnId),
				eq(chatsTurns.agentId, claims.agentId),
				eq(chatsTurns.groupId, claims.groupId),
			),
		);
	if (!turn) throw refused(403, "no_turn", "No such turn in this chat");
	if (turn.threadId !== null)
		throw refused(
			403,
			"in_thread",
			"Threads are seen and controlled only from the chat's main conversation, and this turn is in a thread",
		);
	if (!(await onFor(deps, turn.organizationId)))
		throw refused(403, "threads_off", "This chat has no threads");
	if (!changes) return turn;
	if (turn.parentTurnId !== null || !PERSON_STARTED.has(turn.startedBy))
		throw refused(
			403,
			"not_a_person",
			"You can send to, start or stop a thread only when a person's message started your turn",
		);
	if (turn.superseded || turn.status !== "running")
		throw refused(
			409,
			"not_a_reply",
			"This turn was replaced by a newer message",
		);
	return turn;
}

/** What `ApiThread` shows as going on in a thread, as one word, so a list can filter by it. */
function stateSql(now: Date): SQL<ThreadState> {
	const fresh = new Date(now.getTime() - STALE_TURN_MS);
	const turnThat = (status: "queued" | "running") =>
		exists(
			db
				.select({ id: chatsTurns.id })
				.from(chatsTurns)
				.where(
					and(
						eq(chatsTurns.threadId, chatsThreads.id),
						eq(chatsTurns.status, status),
						eq(chatsTurns.superseded, false),
						isNull(chatsTurns.parentTurnId),
						isNull(chatsTurns.joinedTurnId),
						gt(chatsTurns.createdAt, fresh),
					),
				),
		);
	const asks = exists(
		db
			.select({ id: chatsQuestions.id })
			.from(chatsQuestions)
			.where(and(eq(chatsQuestions.threadId, chatsThreads.id), unanswered)),
	);
	return sql<ThreadState>`case when ${asks} then 'needs-you' when ${turnThat("running")} then 'running' when ${turnThat("queued")} then 'waiting' else 'done' end`;
}

/** The threads of the turn's chat that people see too. */
const inChat = (claims: BoxClaims, where?: SQL) =>
	and(eq(chatsThreads.groupId, claims.groupId), taskNotDeleted(), where);

/** Threads with their state and what each is for, the one used last first. */
async function devThreads(
	claims: BoxClaims,
	where: SQL | undefined,
	now: Date,
	page: { limit: number; offset: number } = { limit: 1, offset: 0 },
): Promise<DevThread[]> {
	const starter = alias(chatsAgents, "starter");
	const rows = await db
		.select({
			thread: chatsThreads,
			state: stateSql(now),
			task: tasks.title,
			trigger: automations.name,
			person: users,
			dev: starter.name,
		})
		.from(chatsThreads)
		.leftJoin(tasks, eq(tasks.id, chatsThreads.taskId))
		.leftJoin(automations, eq(automations.id, chatsThreads.automationId))
		.leftJoin(users, eq(users.id, chatsThreads.createdBy))
		.leftJoin(starter, eq(starter.id, chatsThreads.createdByAgentId))
		.where(inChat(claims, where))
		.orderBy(desc(chatsThreads.lastActiveAt), desc(chatsThreads.id))
		.limit(page.limit)
		.offset(page.offset);
	return rows.map(({ thread, state, task, trigger, person, dev }) => ({
		id: thread.id,
		title: thread.title ?? task ?? "Thread",
		state,
		about: thread.taskId
			? `task ${thread.taskId}`
			: thread.automationRunId
				? `trigger${trigger ? ` "${trigger}"` : ""}`
				: `started by ${
						thread.createdByAgentId === claims.agentId
							? "you"
							: person
								? toUser(person).displayName
								: (dev ?? "someone")
					}`,
		lastActiveAt: thread.lastActiveAt.toISOString(),
		link: threadLink(thread),
	}));
}

async function devThread(
	deps: TurnDeps,
	claims: BoxClaims,
	threadId: string,
): Promise<DevThread> {
	const [view] = await devThreads(
		claims,
		eq(chatsThreads.id, threadId),
		nowOf(deps),
	);
	if (!view) throw notFound();
	return view;
}

const notFound = () =>
	refused(404, "not_found", "This chat has no such thread: list them");

/** A thread of the turn's chat, by its id or how it starts. */
async function threadIn(claims: BoxClaims, given: string): Promise<ThreadRow> {
	const range = idRange(given.replace(/^#/, ""));
	if (!range) throw notFound();
	const [found, another] = await db
		.select()
		.from(chatsThreads)
		.where(inChat(claims, between(chatsThreads.id, ...range)))
		.limit(2);
	if (another)
		throw invalid(
			`More than one thread starts with "${given}": give more of it`,
		);
	if (!found) throw notFound();
	return found;
}

export async function listThreads(
	deps: TurnDeps,
	claims: BoxClaims,
	query: unknown = {},
): Promise<ThreadList> {
	const { limit, offset, status } = parse(listQuery, query);
	await controllingTurn(deps, claims, { changes: false });
	const now = nowOf(deps);
	const where = status ? sql`${stateSql(now)} = ${status}` : undefined;
	const [threads, [all]] = await Promise.all([
		devThreads(claims, where, now, { limit, offset }),
		db
			.select({ total: count() })
			.from(chatsThreads)
			.where(inChat(claims, where)),
	]);
	const total = all?.total ?? 0;
	const next = offset + threads.length;
	return {
		threads,
		total,
		nextOffset: threads.length > 0 && next < total ? next : null,
	};
}

export async function readThread(
	deps: TurnDeps,
	claims: BoxClaims,
	id: string,
	query: unknown = {},
): Promise<ThreadMessages> {
	const { limit } = parse(readQuery, query);
	await controllingTurn(deps, claims, { changes: false });
	const thread = await threadIn(claims, id);
	const place = { groupId: thread.groupId, threadId: thread.id };
	const [view, { messages }, questions] = await Promise.all([
		devThread(deps, claims, thread.id),
		chatForDev(place, limit),
		db
			.select({ question: chatsQuestions, person: users })
			.from(chatsQuestions)
			.leftJoin(users, eq(users.id, chatsQuestions.forUserId))
			.where(and(inPlace(chatsQuestions, place), unanswered))
			.orderBy(chatsQuestions.createdAt),
	]);
	return {
		thread: view,
		messages,
		questions: questions.map(({ question, person }) => ({
			title: question.title,
			parts: (question.parts.length > 0 ? question.parts : [question]).map(
				({ title, options }) => ({
					title,
					options: options.map(({ label }) => label),
				}),
			),
			for: person ? toUser(person).displayName : null,
		})),
	};
}

/** Closes the cards of a Dev's unanswered questions in a thread, and returns what they asked. */
async function closeQuestions(
	place: Place,
	agentId: string,
	only?: SQL,
): Promise<string[]> {
	const closed = await db
		.update(chatsQuestions)
		.set({ status: "cancelled" })
		.where(
			and(
				inPlace(chatsQuestions, place),
				eq(chatsQuestions.agentId, agentId),
				unanswered,
				only,
			),
		)
		.returning();
	for (const question of closed)
		publishIn(question, {
			type: "question.closed",
			groupId: question.groupId,
			question: toQuestion(question),
		});
	return closed.map((question) => question.title);
}

/**
 * The Dev that acts on a message this turn sends to a thread: in a 1:1 the
 * chat's own, in a group the thread's. A member's Dev acts with its owner's
 * access, so it is reached only for its owner, as with a mention.
 */
async function actingDev(
	claims: BoxClaims,
	kind: "direct" | "group",
	thread: ThreadRow,
	roster: RosterDev[],
): Promise<RosterDev | null> {
	const id = kind === "direct" ? claims.agentId : await devOfThread(thread.id);
	const dev = roster.find((candidate) => candidate.id === id);
	if (!dev) return null;
	if (
		dev.id !== claims.agentId &&
		!mentionableDevs(roster, claims.userId).includes(dev)
	)
		throw refused(
			403,
			"not_yours",
			`${dev.name} works in this thread and acts only for its owner: ask it with dev ask, or let its owner write there`,
		);
	return dev;
}

/** The message a tool call posted when it ran before. */
async function postedBy(claims: BoxClaims, toolCallId: string | undefined) {
	if (!toolCallId) return null;
	const [message] = await db
		.select()
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, claims.turnId),
				eq(chatsMessages.toolCallId, toolCallId),
			),
		);
	return message ?? null;
}

/**
 * What follows a message this turn posted in a thread: people see it, the
 * questions it answers close, and the thread's Dev gets its turn on it. A
 * repeated call does all of it again until that turn is queued, and nothing
 * after. Returns what the closed questions asked.
 */
async function actOn(
	deps: TurnDeps,
	claims: BoxClaims,
	thread: ThreadRow,
	message: MessageRow,
	dev: RosterDev | null,
): Promise<string[]> {
	const [queued] = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(eq(chatsTurns.messageId, message.id))
		.limit(1);
	if (queued) return [];
	const { userId } = claims;
	const place = { groupId: thread.groupId, threadId: thread.id };
	if (message.clientId?.startsWith(START_KEY)) {
		await announceThread(thread, message);
		// The person it was started for reads it from here, so the answer there is unread for them.
		if (userId)
			await readUpTo(userId, message).catch((error: unknown) =>
				console.error(
					`[chats] thread ${thread.id}: ${userId} does not follow it:`,
					error,
				),
			);
	} else {
		publishIn(place, {
			type: "message.created",
			message: await messageView(message),
			task: null,
		});
		await touchThread(place);
	}
	if (!dev) return [];
	const closed = await closeQuestions(
		place,
		dev.id,
		userId
			? or(
					isNull(chatsQuestions.forUserId),
					eq(chatsQuestions.forUserId, userId),
				)
			: isNull(chatsQuestions.forUserId),
	);
	await enqueueTurn(deps, {
		...place,
		agentId: dev.id,
		messageId: message.id,
		userId,
	});
	return closed;
}

async function sentTo(
	deps: TurnDeps,
	claims: BoxClaims,
	thread: ThreadRow,
	message: MessageRow,
	dev: RosterDev | null,
): Promise<SentToThread> {
	const closedQuestions = await actOn(deps, claims, thread, message, dev);
	return {
		thread: await devThread(deps, claims, thread.id),
		actedOnBy: dev ? (dev.id === claims.agentId ? "you" : dev.name) : null,
		closedQuestions,
	};
}

/**
 * Finishes a send or a start whose step stopped before it had a result: its
 * message may be posted with no turn on it. Null when it posted none.
 */
export async function resumeSent(
	deps: TurnDeps,
	claims: BoxClaims,
	toolCallId: string,
): Promise<SentToThread | null> {
	const message = await postedBy(claims, toolCallId);
	if (!message?.threadId) return null;
	const { kind } = await controllingTurn(deps, claims, { changes: true });
	const thread = await threadIn(claims, message.threadId);
	const { devs } = await chatForDev(
		{ groupId: thread.groupId, threadId: thread.id },
		1,
	);
	const dev = await actingDev(claims, kind, thread, devs);
	return sentTo(deps, claims, thread, message, dev);
}

/** Posts the Dev's message in a thread; the thread's Dev acts on it. It closes the questions the turn's person could answer there. */
export async function sendToThread(
	deps: TurnDeps,
	claims: BoxClaims,
	id: string,
	input: unknown,
	toolCallId?: string,
): Promise<SentToThread> {
	const { text } = parse(devText, input);
	const { kind } = await controllingTurn(deps, claims, { changes: true });
	const thread = await threadIn(claims, id);
	const place = { groupId: thread.groupId, threadId: thread.id };
	const { devs, people } = await chatForDev(place, 1);
	const dev = await actingDev(claims, kind, thread, devs);
	const [posted] = await db
		.insert(chatsMessages)
		.values({
			...place,
			authorAgentId: claims.agentId,
			turnId: claims.turnId,
			text: writeMentionTokens(text, { devs, people }),
			...(toolCallId ? { toolCallId } : {}),
		})
		.onConflictDoNothing()
		.returning();
	const message = posted ?? (await postedBy(claims, toolCallId));
	if (!message) throw new Error("The message was not stored");
	return sentTo(deps, claims, thread, message, dev);
}

/** Each start of a turn takes the next of its numbered keys, and a chat has a key once: so starts at the same time keep to the limit. */
const START_KEY = "thread-start:";
const startKey = (turnId: string, n: number) => `${START_KEY}${turnId}:${n}`;

async function openNext(
	claims: BoxClaims,
	text: string,
	toolCallId: string | undefined,
): Promise<{ thread: ThreadRow; message: MessageRow }> {
	const title = await titleFrom(text);
	for (let tries = 0; tries <= STARTS_MAX; tries++) {
		const again = await postedBy(claims, toolCallId);
		if (again?.threadId)
			return { thread: await threadIn(claims, again.threadId), message: again };
		const [started] = await db
			.select({ n: count() })
			.from(chatsMessages)
			.where(
				and(
					eq(chatsMessages.turnId, claims.turnId),
					like(chatsMessages.clientId, `${START_KEY}%`),
				),
			);
		const n = (started?.n ?? 0) + 1;
		if (n > STARTS_MAX) break;
		try {
			return await openThread(
				{
					groupId: claims.groupId,
					agentId: claims.agentId,
					createdByAgentId: claims.agentId,
					title,
				},
				{
					authorAgentId: claims.agentId,
					turnId: claims.turnId,
					clientId: startKey(claims.turnId, n),
					text,
					...(toolCallId ? { toolCallId } : {}),
				},
			);
		} catch (error) {
			if (
				!isUniqueViolation(error, "messages_group_client_idx") &&
				!isUniqueViolation(error, "messages_turn_tool_call_idx")
			)
				throw error;
		}
	}
	throw refused(
		409,
		"too_many",
		`One turn starts at most ${STARTS_MAX} threads. Put the rest in one of them, or do it after this`,
	);
}

/** A new thread with the Dev's message, where the Dev works on it. */
export async function startThread(
	deps: TurnDeps,
	claims: BoxClaims,
	input: unknown,
	toolCallId?: string,
): Promise<SentToThread> {
	const { text } = parse(devText, input);
	await controllingTurn(deps, claims, { changes: true });
	const { devs, people } = await chatForDev(
		{ groupId: claims.groupId, threadId: null },
		1,
	);
	const { thread, message } = await openNext(
		claims,
		writeMentionTokens(text, { devs, people }),
		toolCallId,
	);
	const me = devs.find((dev) => dev.id === claims.agentId);
	if (!me) throw refused(403, "no_dev", "You are not in this chat any more");
	return sentTo(deps, claims, thread, message, me);
}

/** Ends the Dev's own work in a thread: its turns, its background work and its questions. */
export async function stopThread(
	deps: TurnDeps,
	claims: BoxClaims,
	id: string,
): Promise<StoppedThread> {
	await controllingTurn(deps, claims, { changes: true });
	const thread = await threadIn(claims, id);
	const place = { groupId: thread.groupId, threadId: thread.id };
	const turns = await stopTurnsIn(deps, claims.agentId, place);
	const scope = {
		...place,
		agentId: claims.agentId,
		turnId: claims.turnId,
		sessionId: "",
	};
	const background = withHelpers(
		backgroundHost(deps, scope),
		helperTasks(deps, scope),
	);
	const working = (await background.inChat()).filter(
		(work) => work.status === "running",
	);
	const [ended, closedQuestions, others] = await Promise.all([
		Promise.all(
			working.map(async (work) =>
				(await background.stop(work.id)) ? [work.description] : [],
			),
		),
		closeQuestions(place, claims.agentId),
		db
			.selectDistinct({ name: chatsAgents.name })
			.from(chatsTurns)
			.innerJoin(chatsAgents, eq(chatsAgents.id, chatsTurns.agentId))
			.where(
				and(
					inPlace(chatsTurns, place),
					ne(chatsTurns.agentId, claims.agentId),
					isNull(chatsTurns.parentTurnId),
					isNull(chatsTurns.joinedTurnId),
					eq(chatsTurns.superseded, false),
					inArray(chatsTurns.status, ["queued", "running"]),
				),
			),
	]);
	const [task] = thread.taskId
		? await db
				.select({ assigneeAgentId: chatsTasks.assigneeAgentId })
				.from(chatsTasks)
				.where(eq(chatsTasks.taskId, thread.taskId))
		: [];
	return {
		thread: await devThread(deps, claims, thread.id),
		runningTurns: turns.filter(({ status }) => status === "running").length,
		waitingTurns: turns.filter(({ status }) => status === "queued").length,
		background: ended.flat(),
		closedQuestions,
		othersAtWork: others.map(({ name }) => name),
		taskId: task?.assigneeAgentId === claims.agentId ? thread.taskId : null,
	};
}

/** The `threads` tool of a turn's step. */
export const stepThreads = (
	deps: TurnDeps,
	claims: BoxClaims,
): ThreadActions => ({
	list: (query) => listThreads(deps, claims, query),
	read: (id, query) => readThread(deps, claims, id, query),
	send: (id, text, toolCallId) =>
		sendToThread(deps, claims, id, { text }, toolCallId),
	start: (text, toolCallId) => startThread(deps, claims, { text }, toolCallId),
	stop: (id) => stopThread(deps, claims, id),
	resume: (toolCallId) => resumeSent(deps, claims, toolCallId),
});
