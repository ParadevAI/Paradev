import { setTimeout as delay } from "node:timers/promises";
import {
	describeDev,
	ownedByGroup,
	renderMentions,
} from "@superset/chats-core";
import { db, dbWs } from "@superset/db/client";
import {
	type ChatsTurnStopReason,
	type ChatsTurnTrace,
	chatsAgentReads,
	chatsAgentSeedFiles,
	chatsAgents,
	chatsGroupAgents,
	chatsGroupMembers,
	chatsGroups,
	chatsHelpers,
	chatsJobs,
	chatsMessages,
	chatsQuestions,
	chatsSessions,
	chatsTurns,
	users,
} from "@superset/db/schema";
import { chatsGroupChannel } from "@superset/shared/chats-realtime";
import {
	and,
	asc,
	between,
	desc,
	eq,
	gt,
	gte,
	inArray,
	isNotNull,
	isNull,
	lt,
	ne,
	notExists,
	notLike,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import {
	type AnyPgColumn,
	alias,
	type PgDatabase,
	type PgQueryResultHKT,
} from "drizzle-orm/pg-core";
import { env } from "../../../env";
import { posthog } from "../../../lib/analytics";
import { publishAutomationsChanged } from "../devAutomations/utils/publishAutomationsChanged";
import { settleTurnEvent } from "../eventMessages";
import { lentPlugins, PARADEV_APP } from "../lentPlugins/lentPlugins";
import { publishChats } from "../publish";
import { cardInMainChat } from "../tasks/task-store";
import {
	failureIsOnTask,
	markTaskStarted,
	markTaskTurnEnded,
	taskTurnText,
} from "../tasks/task-turn";
import {
	askedOfPerson,
	attentionTurnText,
	tellMainChat,
	waitsForThreads,
} from "../threads/attention";
import {
	ASKED_BY_PEOPLE,
	endTakenEvents,
	eventsEndedWith,
	firstAsked,
	firstWaitingEvent,
	lockDev,
} from "../threads/eventQueue";
import { inPlace, mainOf, type Place, publishIn } from "../threads/place";
import { threadTaskNote } from "../threads/task-thread";
import {
	devOfThread,
	followMentioned,
	threadNote,
	touchThread,
} from "../threads/threads";
import {
	ANY_TASK_CHANGE,
	messageView,
	sharedFiles,
	toQuestion,
	toUser,
} from "../views";
import {
	devPlugins,
	lentTurnApps,
	mayUseParadev,
	turnApps,
} from "./app-access";
import { type BoxKeys, signBoxCredential } from "./box-tokens";
import type { Box, BoxProvider, RunnerClient, TurnStart } from "./boxes";
import { textWithFile } from "./dev-files";
import {
	type Claim,
	type FinishOptions,
	STALE_TURN_MS,
	TURN_MAX_MS,
	TURN_WAIT_MS,
	type TurnOutcome,
} from "./flow";
import { stopFunctionTurnProcesses } from "./foreground-jobs";
import type { FunctionTurnDeps } from "./function-turn";
import type { HelperRun } from "./helper-flow";
import { scheduleIdleStop } from "./idle-stop";
import { type Flags, runtimeForDev, type TurnRuntime } from "./loop-outside";
import { messageIdRange } from "./message-id-range";
import { rememberedFlags } from "./remembered-flags";
import {
	loadRoster,
	mentionableDevs,
	type RosterDev,
	resolveMentions,
	writeMentionTokens,
} from "./roster";
import { openRow } from "./sessions";
import { formatTime, messageIdField, turnHeader } from "./turn-header";
import { dbWakeLeases, type WakeLeases, wakeWaitMs } from "./wake-lease";

/** A request to run a Dev in a group because of a message. */
export interface TurnRequest extends Place {
	agentId: string;
	messageId: string;
	/** The person the turn acts for, when a Dev wrote the message for them. */
	userId?: string | null;
}

/**
 * How turns run: one run per turn. The `settled` and `free` signals wake a
 * turn's run early; a run that misses one finds out on its next check.
 */
export interface TurnRuns {
	start(turnId: string): Promise<{ outcome: () => Promise<TurnOutcome> }>;
	/** Starts the run that waits until `at` to stop the Dev's idle box. `scheduleIdleStop` keeps it to one per Dev. */
	idleStop(agentId: string, at: Date): Promise<void>;
	/** The runner reported the turn settled, or a newer message superseded it. */
	settled(turnId: string): Promise<void>;
	/** The Dev may be free: the queued turn should check again. */
	free(turnId: string): Promise<void>;
	/** Wakes the queued turn's run; false when no run holds the turn any more. */
	wakeQueued?(turnId: string): Promise<boolean>;
	/** Watches a background job in the Dev's box until it ends. One run per job. */
	watchJob(agentId: string, jobId: string): Promise<void>;
	/** Runs one turn of a helper, beside the Dev's turns. One run per helper turn. */
	runHelper(run: HelperRun): Promise<void>;
	/** A helper the turn waits for ended: the turn should check its helpers again. */
	agentsEnded(turnId: string): Promise<void>;
}

/** The request that carries a Dev's question lives 300 s at most; the wait for the answer ends before it. */
const ASK_ANSWER_MS = 240_000;

/** Runs that wake at a task's time. A run for a task that changed since does nothing. */
export interface TaskRuns {
	schedule(taskId: string, version: number, at: Date): Promise<void>;
	/** True where `armMissedTasks` runs on a schedule, so a run need not sleep for long. */
	swept?: boolean;
}

export interface TurnDeps {
	boxes: BoxProvider;
	runner: RunnerClient;
	turnRuns: TurnRuns;
	/** Absent where one process outlives its requests: there a timer holds each task's time. */
	taskRuns?: TaskRuns;
	/** How long a Dev waits for another's answer. For tests. */
	askAnswerMs?: number;
	/** Signs each box's credential and the tokens it accepts. */
	boxKeys: () => Promise<BoxKeys>;
	/** Where a box reaches the API's routes for boxes. */
	boxApiUrl: string;
	/**
	 * Decides whether one of a group's Devs should answer a message nobody
	 * addressed, and which. Absent where there is no key for it: the group
	 * then stays quiet unless a Dev is mentioned.
	 */
	speakUp?: (input: {
		group: string;
		sender: string;
		text: string;
		recent: { author: string; text: string }[];
		devs: { id: string; name: string; description: string }[];
	}) => Promise<string | null>;
	/** No model key: boxes run the scripted model, so the loop still works end to end. */
	fauxModel: boolean;
	/** New Devs and new groups' Devs open their chats with a hello. */
	greets: boolean;
	idleTimeoutMs: number;
	/** Where a queued turn's runtime comes from; PostHog, remembered for a while, unless a test gives others. */
	flags?: Flags;
	now?: () => Date;
	/** What a turn whose runtime is "function" runs on; absent where none run. */
	functionTurns?: FunctionTurnDeps;
	/** Where the claim to wake a Dev's box is kept: the Dev's row unless a test gives another place. */
	wakeLeases?: WakeLeases;
	/** How long a server first waits before it checks again a box that another server wakes. For tests. */
	wakePollMs?: number;
}

/** How long one Dev's question to another waits for a busy Dev before giving up. */
const ASK_WAIT_MS = 120_000;
const BOX_LEFT_MIN_MS = TURN_MAX_MS + 5 * 60_000;
/** For a provider that does not give its own: longer than a wake of the slowest provider. */
const WAKE_BUDGET_MS = 4 * 60_000;
export { TURN_WAIT_MS };
const REASON_MAX = 160;

type AgentRow = typeof chatsAgents.$inferSelect;
type TurnRow = typeof chatsTurns.$inferSelect;
type Status = AgentRow["status"];

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

function shortReason(error: unknown): string {
	const line =
		(error instanceof Error ? error.message : String(error)).split("\n")[0] ||
		"something went wrong";
	return line.length > REASON_MAX ? `${line.slice(0, REASON_MAX - 1)}…` : line;
}

async function findTurn(turnId: string): Promise<TurnRow | null> {
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn ?? null;
}

/** Sets the Dev's box status and tells the chat. */
async function setStatus(
	agentId: string,
	place: Place,
	status: Status,
	fields: Partial<AgentRow> = {},
) {
	await db
		.update(chatsAgents)
		.set({ status, ...fields })
		.where(eq(chatsAgents.id, agentId));
	publishIn(place, {
		type: "dev.status",
		devId: agentId,
		groupId: place.groupId,
		status,
	});
}

const turnEvent = (turn: TurnRow) => ({
	devId: turn.agentId,
	groupId: turn.groupId,
	turnId: turn.id,
	...(turn.parentTurnId ? { parentTurnId: turn.parentTurnId } : {}),
});

const HELLO_TITLES = { dev: "New Dev", group: "New group" };

/**
 * A message for a Dev in a chat or a thread: queues a turn and supersedes the one that
 * Dev has queued or running there (its hello too), so a new message cancels
 * and restarts. Taken under the Dev's row lock, as claims are.
 */
export async function enqueueTurn(
	deps: TurnDeps,
	request: TurnRequest,
): Promise<void> {
	const runtime = await runtimeIn(deps, request.agentId, request);
	const { turn, replaced } = await dbWs.transaction(async (tx) => {
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, request.agentId))
			.for("update");
		const replaced = await tx
			.update(chatsTurns)
			.set({ superseded: true, stopReason: firstStopReason("replaced") })
			.where(
				and(
					eq(chatsTurns.agentId, request.agentId),
					inPlace(chatsTurns, request),
					inArray(chatsTurns.status, ["queued", "running"]),
					isNull(chatsTurns.joinedTurnId),
					// A first message replaces the hello, so the person gets one answer.
					inArray(chatsTurns.startedBy, ["message", "hello"]),
				),
			)
			.returning(replacedColumns);
		const [turn] = await tx
			.insert(chatsTurns)
			.values({ ...request, runtime, startedBy: "message" })
			.returning();
		if (!turn) throw new Error("The turn was not stored");
		return { turn, replaced };
	});
	await stopReplaced(deps, replaced);
	await startQueued(deps, turn);
}

const replacedColumns = {
	id: chatsTurns.id,
	agentId: chatsTurns.agentId,
	groupId: chatsTurns.groupId,
	threadId: chatsTurns.threadId,
	status: chatsTurns.status,
	runtime: chatsTurns.runtime,
	joinedTurnId: chatsTurns.joinedTurnId,
};

type ReplacedTurn = {
	[K in keyof typeof replacedColumns]: TurnRow[K];
};

/**
 * Marks the turns superseded, under the row locks of their Devs as a claim and an end of a turn are: each changes
 * several turns, in no fixed order.
 */
const supersede = (where: SQL | undefined, reason: ChatsTurnStopReason) =>
	dbWs.transaction(async (tx): Promise<ReplacedTurn[]> => {
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(
				inArray(
					chatsAgents.id,
					tx.select({ id: chatsTurns.agentId }).from(chatsTurns).where(where),
				),
			)
			.orderBy(asc(chatsAgents.id))
			.for("update");
		return tx
			.update(chatsTurns)
			.set({ superseded: true, stopReason: firstStopReason(reason) })
			.where(where)
			.returning(replacedColumns);
	});

/** Turns marked superseded: their runs wake and end them, and a running function turn's commands stop. */
async function stopReplaced(deps: TurnDeps, stopped: ReplacedTurn[]) {
	// A message or event that another turn took has no run or commands of its own.
	const replaced = stopped.filter((turn) => turn.joinedTurnId === null);
	await Promise.all(
		replaced.map((turn) =>
			turn.status === "running"
				? deps.turnRuns.settled(turn.id)
				: deps.turnRuns.free(turn.id),
		),
	);
	const sessions = new Map(
		replaced
			.filter(
				(turn) => turn.status === "running" && turn.runtime === "function",
			)
			.map((turn) => [
				`${turn.agentId}:${turn.threadId ?? turn.groupId}`,
				turn,
			]),
	);
	await Promise.all(
		[...sessions.values()].map((turn) =>
			stopFunctionTurnProcesses(deps, turn).catch((error: unknown) =>
				console.error(
					`[chats] the replaced turn of ${turn.agentId} kept its commands:`,
					error,
				),
			),
		),
	);
}

/** The turns answering a message now: queued or running, and not replaced yet. */
const openTurnsOn = (messageId: string) =>
	and(
		eq(chatsTurns.messageId, messageId),
		inArray(chatsTurns.status, ["queued", "running"]),
		eq(chatsTurns.superseded, false),
	);

/**
 * A person edited a message: each Dev with a turn on it queued or running
 * gets a new turn on the edited text, as a new message gives one.
 */
export async function restartTurnsOn(
	deps: TurnDeps,
	messageId: string,
): Promise<void> {
	const open = await db
		.selectDistinct({
			agentId: chatsTurns.agentId,
			groupId: chatsTurns.groupId,
			threadId: chatsTurns.threadId,
		})
		.from(chatsTurns)
		.where(openTurnsOn(messageId));
	await Promise.all(
		open.map((turn) => enqueueTurn(deps, { ...turn, messageId })),
	);
}

/**
 * A person deletes a message: its turns queued or running end with no reply.
 * Call it before the message goes, which clears the turns' message.
 */
export async function endTurnsOn(
	deps: TurnDeps,
	messageId: string,
): Promise<void> {
	await stopReplaced(deps, await supersede(openTurnsOn(messageId), "deleted"));
}

/**
 * Devs taken out of a chat: their turns queued or running there end with no
 * reply. Call it before their sessions there go, which their commands stop by.
 */
export async function endTurnsIn(
	deps: TurnDeps,
	groupId: string,
	agentIds: string[],
): Promise<void> {
	if (agentIds.length === 0) return;
	const replaced = await supersede(
		and(
			eq(chatsTurns.groupId, groupId),
			inArray(chatsTurns.agentId, agentIds),
			inArray(chatsTurns.status, ["queued", "running"]),
		),
		"cancelled",
	);
	await stopReplaced(deps, replaced);
}

/**
 * The Dev's own work in a chat or a thread stops: its turns queued or running
 * there end with no reply. The events a turn took stop with it, or the unread
 * ones would go back to the queue; what it returns leaves them out.
 * Another Dev's question to it goes on.
 */
export async function stopTurnsIn(
	deps: TurnDeps,
	agentId: string,
	place: Place,
): Promise<Pick<TurnRow, "id" | "status">[]> {
	const stopped = await supersede(
		and(
			eq(chatsTurns.agentId, agentId),
			inPlace(chatsTurns, place),
			isNull(chatsTurns.parentTurnId),
			eq(chatsTurns.superseded, false),
			inArray(chatsTurns.status, ["queued", "running"]),
		),
		"cancelled",
	);
	const turns = stopped.filter((turn) => turn.joinedTurnId === null);
	await stopReplaced(deps, turns);
	return turns;
}

/**
 * A thread that is deleted: its turns queued or running end with no reply.
 * Call it before the thread goes, which their rows go with.
 */
export async function endTurnsInThread(
	deps: TurnDeps,
	threadId: string,
): Promise<void> {
	const replaced = await supersede(
		and(
			eq(chatsTurns.threadId, threadId),
			inArray(chatsTurns.status, ["queued", "running"]),
		),
		"deleted",
	);
	await stopReplaced(deps, replaced);
	// Their runs will find no row to finish, so the Dev would stay working.
	for (const { id } of replaced)
		await finishTurn(deps, id, { timedOut: false });
}

/** A turn superseded twice keeps the reason it was stopped for first. */
const firstStopReason = (reason: ChatsTurnStopReason) =>
	sql<ChatsTurnStopReason>`coalesce(${chatsTurns.stopReason}, ${reason})`;

/** Why a turn ended, for its `turn.ended`. */
export type TurnEndReason = "done" | "failed" | ChatsTurnStopReason;

const endReason = (
	turn: Pick<TurnRow, "superseded" | "stopReason">,
	error: string | null,
): TurnEndReason =>
	turn.superseded ? (turn.stopReason ?? "replaced") : error ? "failed" : "done";

export const turnFlags = rememberedFlags(posthog);

/** What a new turn of the Dev runs on: read from the flag once, when the turn is queued, and kept on its row. */
export function runtimeForTurn(deps: Pick<TurnDeps, "flags">, agentId: string) {
	return runtimeForDev(deps.flags ?? turnFlags, agentId);
}

/** `runtimeForTurn` in a place: a thread has a session of its own, which only a function turn keeps. */
export async function runtimeIn(
	deps: Pick<TurnDeps, "flags">,
	agentId: string,
	{ threadId }: Pick<Place, "threadId">,
): Promise<TurnRuntime> {
	return threadId === null ? runtimeForTurn(deps, agentId) : "function";
}

const notTold = (turnId: string) => (failure: unknown) =>
	console.error(`[chats] turn ${turnId}: the main chat was not told:`, failure);

/** For a turn that ended without `finishTurn`: its thread's error reaches the main chat too. */
async function tellOfFailure(deps: TurnDeps, turn: TurnRow) {
	if (!turn.error) return;
	await askedOfPerson(turn, nowOf(deps))
		.then((asks) => asks && tellMainChat(deps, turn, asks))
		.catch(notTold(turn.id));
}

/** A turn got no run, and was ended with a note saying so. */
export class TurnNotStarted extends Error {}

/** Starts a queued turn's run. A turn that gets none is ended: left queued, nothing would ever end it. */
export async function startRun(deps: TurnDeps, turnId: string) {
	try {
		return await deps.turnRuns.start(turnId);
	} catch (failure) {
		const error = "it could not start";
		const [turn] = await db
			.update(chatsTurns)
			.set({ status: "ended", error, endedAt: nowOf(deps) })
			.where(
				and(
					eq(chatsTurns.id, turnId),
					eq(chatsTurns.status, "queued"),
					isNull(chatsTurns.joinedTurnId),
				),
			)
			.returning();
		if (turn) {
			const onEvent = await settleTurnEvent(turn, { error }).catch(() => false);
			publishIn(turn, {
				type: "turn.ended",
				...turnEvent(turn),
				error,
				reason: "failed",
				...(turn.parentTurnId ? {} : { noted: true }),
			});
			if (turn.taskId) {
				await markTaskTurnEnded(
					{ ...turn, taskId: turn.taskId },
					{ error, superseded: false, answer: null },
				).catch(() => {});
			}
			if (!turn.parentTurnId && !onEvent)
				await postNote(turn, error).catch(() => {});
			await tellOfFailure(deps, turn);
		}
		throw new TurnNotStarted(error, { cause: failure });
	}
}

/** Starts the run of a turn just stored. The apps count one in a thread as waiting until it starts. */
export async function startQueued(deps: TurnDeps, turn: TurnRow) {
	if (turn.threadId !== null)
		publishIn(turn, { type: "turn.queued", ...turnEvent(turn) });
	return startRun(deps, turn.id);
}

/**
 * A task for a Dev: queues a turn where the task is worked on, unless one for
 * the task is already queued or running. A task's turn neither cancels a
 * message's turn nor is cancelled by one. In a thread, a Dev that just gave
 * the task away may still end its turn, which does not hold up the next Dev.
 */
export async function enqueueTaskTurn(
	deps: TurnDeps,
	request: {
		agentId: string;
		taskId: string;
		userId: string | null;
	} & Place,
): Promise<void> {
	const runtime = await runtimeIn(deps, request.agentId, request);
	await endStaleTurns(deps, request.agentId);
	const turn = await dbWs.transaction(async (tx) => {
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, request.agentId))
			.for("update");
		const [open] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.taskId, request.taskId),
					inArray(chatsTurns.status, ["queued", "running"]),
					request.threadId === null
						? undefined
						: and(
								eq(chatsTurns.superseded, false),
								eq(chatsTurns.agentId, request.agentId),
							),
				),
			)
			.limit(1);
		if (open) return null;
		const [turn] = await tx
			.insert(chatsTurns)
			.values({ ...request, runtime, startedBy: "task" })
			.returning();
		if (!turn) throw new Error("The turn was not stored");
		return turn;
	});
	if (turn) await startQueued(deps, turn);
}

/**
 * A task with a thread is taken from its Dev: the Dev's turns for the task and
 * in its thread end with no reply, and its questions there close. The turn in
 * which the Dev gave the task away itself, `actingTurnId`, goes on to its end.
 */
export async function stopFormerDev(
	deps: TurnDeps,
	{
		taskId,
		threadId,
		agentId,
		actingTurnId,
	}: {
		taskId: string;
		threadId: string | null;
		agentId: string;
		actingTurnId?: string;
	},
): Promise<void> {
	const replaced = await supersede(
		and(
			eq(chatsTurns.agentId, agentId),
			or(
				eq(chatsTurns.taskId, taskId),
				threadId === null ? undefined : eq(chatsTurns.threadId, threadId),
			),
			actingTurnId ? ne(chatsTurns.id, actingTurnId) : undefined,
			inArray(chatsTurns.status, ["queued", "running"]),
		),
		"cancelled",
	);
	await stopReplaced(deps, replaced);
	await closeQuestions(
		and(
			eq(chatsQuestions.agentId, agentId),
			or(
				eq(chatsQuestions.taskId, taskId),
				threadId === null ? undefined : eq(chatsQuestions.threadId, threadId),
			),
		),
	);
}

/**
 * A Dev gets a task that it gave away in a turn that still runs: that turn ends with no reply, so that it does not end
 * the task, and the Dev starts with a new one.
 */
export async function stopLeftTaskTurn(
	deps: TurnDeps,
	{
		taskId,
		agentId,
		actingTurnId,
	}: { taskId: string; agentId: string; actingTurnId?: string },
): Promise<void> {
	const left = await supersede(
		and(
			eq(chatsTurns.agentId, agentId),
			eq(chatsTurns.taskId, taskId),
			eq(chatsTurns.startedBy, "task"),
			eq(chatsTurns.superseded, false),
			actingTurnId ? ne(chatsTurns.id, actingTurnId) : undefined,
			inArray(chatsTurns.status, ["queued", "running"]),
		),
		"cancelled",
	);
	await stopReplaced(deps, left);
}

/**
 * Step 1: take the turn's session if it is free. A function turn waits only
 * for a running turn of the Dev in its place, and in a thread for one of the
 * Dev's `THREAD_TURNS_MAX` slots. A box turn waits for a running
 * turn of the Dev anywhere. The Dev's row lock serializes claims. A
 * superseded turn, or one that waited too long, ends here. An event that
 * another turn took is that turn's: its own run is over.
 */
export async function claimTurn(
	deps: TurnDeps,
	turnId: string,
): Promise<Claim> {
	let ended: { turn: TurnRow; error: string | null } | null = null;
	let ahead: Ahead | null = null;
	const claim = await dbWs.transaction(async (tx): Promise<Claim> => {
		const [turn] = await tx
			.select()
			.from(chatsTurns)
			.where(eq(chatsTurns.id, turnId));
		if (!turn || turn.status === "ended" || turn.joinedTurnId) {
			return { kind: "done", outcome: { cancelled: true } };
		}
		if (turn.status === "running")
			return { kind: "run", runtime: turn.runtime };
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, turn.agentId))
			.for("update");
		const now = nowOf(deps);
		const [current] = await tx
			.select()
			.from(chatsTurns)
			.where(eq(chatsTurns.id, turnId));
		if (current?.joinedTurnId)
			return { kind: "done", outcome: { cancelled: true } };
		const held =
			current && !current.superseded
				? await waitsForThreads(tx, current, now)
				: null;
		if (held === "joining") return { kind: "wait" };
		if (!current || current.superseded || held === "nothing") {
			await tx
				.update(chatsTurns)
				.set({
					status: "ended",
					endedAt: now,
					...(held === "nothing"
						? { superseded: true, stopReason: "cancelled" as const }
						: {}),
				})
				.where(eq(chatsTurns.id, turnId));
			ended = { turn: { ...turn, superseded: true }, error: null };
			return { kind: "done", outcome: { cancelled: true } };
		}
		const [busy] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, turn.agentId),
					eq(chatsTurns.status, "running"),
					ne(chatsTurns.id, turnId),
					isNull(chatsTurns.joinedTurnId),
					gt(chatsTurns.startedAt, new Date(now.getTime() - STALE_TURN_MS)),
					turn.runtime === "function" ? inPlace(chatsTurns, turn) : undefined,
				),
			)
			.limit(1);
		const blocked = busy !== undefined || (await threadsAreFull(tx, turn, now));
		if (!blocked) ahead = await aheadInThread(tx, turn, now);
		if (blocked || ahead) {
			const wait = turn.parentTurnId ? ASK_WAIT_MS : TURN_WAIT_MS;
			if (now.getTime() - turn.createdAt.getTime() < wait) {
				return { kind: "wait" };
			}
			const error = "it was busy for too long";
			await tx
				.update(chatsTurns)
				.set({ status: "ended", error, endedAt: now })
				.where(eq(chatsTurns.id, turnId));
			ended = { turn, error };
			return { kind: "done", outcome: { error, busy: true } };
		}
		await tx
			.update(chatsTurns)
			.set({ status: "running", startedAt: now })
			.where(eq(chatsTurns.id, turnId));
		return { kind: "run", runtime: turn.runtime };
	});
	const settled = ended as { turn: TurnRow; error: string | null } | null;
	if (settled) {
		const { turn, error } = settled;
		const unsaid = (failure: unknown) =>
			console.error(`[chats] turn ${turnId}: its end was not told:`, failure);
		publishRunChanged(turn);
		if (turn.threadId !== null) {
			publishIn(turn, {
				type: "turn.ended",
				...turnEvent(turn),
				...(error ? { error, noted: !turn.parentTurnId } : {}),
				reason: endReason(turn, error),
			});
		}
		const onEvent = await settleTurnEvent(turn, settled);
		if (error && turn.taskId) {
			await markTaskTurnEnded(
				{ ...turn, taskId: turn.taskId },
				{ error, superseded: false, answer: null },
			).catch(unsaid);
		}
		if (error && !turn.parentTurnId && !onEvent)
			await postNote(turn, error).catch(unsaid);
		await tellOfFailure(deps, { ...settled.turn, error });
		await settleDevStatus(settled.turn, {
			boxUp: (await deps.boxes.status(settled.turn.agentId)) !== null,
			now: nowOf(deps),
		});
	}
	const first = ahead as Ahead | null;
	if (first) {
		const isOld =
			nowOf(deps).getTime() - first.createdAt.getTime() > QUEUED_RUN_CHECK_MS;
		await (isOld ? pickUpAgain(deps, first.id) : deps.turnRuns.free(first.id));
	}
	return claim;
}

type Ahead = Pick<TurnRow, "id" | "createdAt">;

/** The turn that goes before an event's turn in its thread: a person's, else the event that waits longest, so events are read in the order they came. */
async function aheadInThread(
	tx: Pick<typeof dbWs, "select">,
	turn: TurnRow,
	now: Date,
): Promise<Ahead | null> {
	if (turn.threadId === null || turn.startedBy !== "automation") return null;
	const asked = await firstAsked(tx, turn, now);
	if (asked) return asked;
	const first = await firstWaitingEvent(tx, turn);
	return first && first.id !== turn.id ? first : null;
}

/** How many of a Dev's threads work at once, beside its main conversations. */
const THREAD_TURNS_MAX = 5;

/** Whether a thread's turn has to wait for another thread. Another Dev's question never does: a turn waits on its answer. */
async function threadsAreFull(
	tx: Pick<typeof dbWs, "select">,
	turn: TurnRow,
	now: Date,
): Promise<boolean> {
	if (turn.threadId === null || turn.parentTurnId !== null) return false;
	const others = await tx
		.select({
			status: chatsTurns.status,
			startedBy: chatsTurns.startedBy,
			threadId: chatsTurns.threadId,
		})
		.from(chatsTurns)
		.where(
			and(
				eq(chatsTurns.agentId, turn.agentId),
				isNotNull(chatsTurns.threadId),
				isNull(chatsTurns.parentTurnId),
				isNull(chatsTurns.joinedTurnId),
				ne(chatsTurns.id, turn.id),
				or(
					and(
						eq(chatsTurns.status, "running"),
						gt(chatsTurns.startedAt, new Date(now.getTime() - STALE_TURN_MS)),
					),
					and(
						eq(chatsTurns.status, "queued"),
						eq(chatsTurns.superseded, false),
						gt(chatsTurns.createdAt, new Date(now.getTime() - TURN_WAIT_MS)),
					),
				),
			),
		);
	const working = new Set(
		others
			.filter((other) => other.status === "running")
			.map((other) => other.threadId),
	);
	if (ASKED_BY_PEOPLE.includes(turn.startedBy))
		return working.size >= THREAD_TURNS_MAX;
	const next = new Set(
		others
			.filter(
				(other) =>
					other.status === "queued" &&
					ASKED_BY_PEOPLE.includes(other.startedBy) &&
					!working.has(other.threadId),
			)
			.map((other) => other.threadId),
	);
	return working.size + next.size >= THREAD_TURNS_MAX;
}

/**
 * Who the Dev is, for the box's prompt: its kind, the group it serves or the
 * person it belongs to, and its description as others read it. Read at wake,
 * so a rename shows in the next box.
 */
async function identityEnv(agent: AgentRow): Promise<Record<string, string>> {
	if (agent.kind === "group" || agent.kind === "added") {
		const [group] = agent.groupId
			? await db
					.select({ title: chatsGroups.title })
					.from(chatsGroups)
					.where(eq(chatsGroups.id, agent.groupId))
			: [];
		if (!group) return {};
		return {
			DEV_KIND: agent.kind,
			DEV_GROUP_NAME: group.title,
			DEV_DESCRIPTION: agent.description,
		};
	}
	const [owner] = agent.ownerUserId
		? await db.select().from(users).where(eq(users.id, agent.ownerUserId))
		: [];
	if (!owner) return {};
	const ownerName = toUser(owner).displayName;
	return {
		DEV_KIND: agent.kind,
		DEV_OWNER_NAME: ownerName,
		DEV_DESCRIPTION: describeDev(agent, agent.description, {
			isOwner: false,
			ownerName,
		}),
	};
}

/** The Dev's running box, by its id. */
export interface BoxAccess {
	boxId: string;
}

const boxStarts = new WeakMap<BoxProvider, Map<string, Promise<Box>>>();

/**
 * Callers in one process share one start. Across processes the Dev's wake
 * lease lets one server wake, create or remove the box at a time, and the
 * others wait for its box. `onStart` runs only for the caller that starts the
 * box.
 */
export async function ensureBox(
	deps: TurnDeps,
	boxKey: string,
	opts: {
		onStart?: () => Promise<void>;
		/** The turn that starts here, so a box whose session would end during it is replaced. */
		replaceExpiringFor?: string;
	} = {},
): Promise<BoxAccess> {
	let starts = boxStarts.get(deps.boxes);
	if (!starts) {
		starts = new Map();
		boxStarts.set(deps.boxes, starts);
	}
	let start = starts.get(boxKey);
	if (!start) {
		const own = liveBox(
			deps,
			boxKey,
			opts.onStart,
			opts.replaceExpiringFor,
		).finally(() => {
			if (starts.get(boxKey) === own) starts.delete(boxKey);
		});
		starts.set(boxKey, own);
		start = own;
	}
	return { boxId: (await start).id };
}

/** The Dev's box, woken with a new id when it is stopped. Only the server with the wake lease wakes it. */
async function liveBox(
	deps: TurnDeps,
	agentId: string,
	onStart?: () => Promise<void>,
	replaceExpiringFor?: string,
): Promise<Box> {
	const leases = deps.wakeLeases ?? dbWakeLeases;
	for (let checks = 0; ; checks++) {
		const running = await deps.boxes.status(agentId, { fresh: checks > 0 });
		const expiring =
			running?.expiresAt &&
			running.expiresAt.getTime() - nowOf(deps).getTime() < BOX_LEFT_MIN_MS;
		if (running && !(expiring && replaceExpiringFor)) return running;
		const until = await leases.take(
			agentId,
			deps.boxes.wakeBudgetMs ?? WAKE_BUDGET_MS,
		);
		if (!until) {
			await delay(wakeWaitMs(checks, deps.wakePollMs));
			continue;
		}
		try {
			return await wakeBox(deps, agentId, {
				running,
				onStart,
				replaceExpiringFor,
			});
		} finally {
			await leases
				.release(agentId, until)
				.catch((error: unknown) =>
					console.error(`[chats] the wake lease of ${agentId} stays:`, error),
				);
		}
	}
}

async function wakeBox(
	deps: TurnDeps,
	agentId: string,
	{
		running,
		onStart,
		replaceExpiringFor,
	}: {
		running: Box | null;
		onStart?: () => Promise<void>;
		replaceExpiringFor?: string;
	},
): Promise<Box> {
	if (running && replaceExpiringFor) {
		const stopped = await stopExpiringBox(
			deps,
			agentId,
			running.id,
			replaceExpiringFor,
		);
		const kept = stopped
			? null
			: await deps.boxes.status(agentId, { fresh: true });
		if (kept) return kept;
	}
	await onStart?.();
	const [[agent], keys, seeds] = await Promise.all([
		db.select().from(chatsAgents).where(eq(chatsAgents.id, agentId)),
		deps.boxKeys(),
		db
			.select({
				path: chatsAgentSeedFiles.path,
				content: chatsAgentSeedFiles.content,
			})
			.from(chatsAgentSeedFiles)
			.where(eq(chatsAgentSeedFiles.agentId, agentId)),
	]);
	if (!agent) throw new Error("the Dev is gone");
	const boxId = `box_${crypto.randomUUID()}`;
	const box = await deps.boxes.wake(agentId, {
		boxId,
		credential: await signBoxCredential(keys, { agentId, boxId }),
		env: {
			DEV_API_URL: deps.boxApiUrl,
			DEV_BOX_PUBLIC_KEY: keys.publicKeyText,
			DEV_NAME: agent.name,
			...(await identityEnv(agent)),
			...(deps.fauxModel ? { DEV_FAUX_MODEL: "1" } : {}),
		},
		files: Object.fromEntries(seeds.map((seed) => [seed.path, seed.content])),
	});
	// The API accepts a box's credential only while it is the Dev's recorded box.
	await db
		.update(chatsAgents)
		.set({ boxId: box.id })
		.where(eq(chatsAgents.id, agentId));
	// Written once: from here the files are the Dev's own to change.
	if (seeds.length > 0) {
		await db.delete(chatsAgentSeedFiles).where(
			and(
				eq(chatsAgentSeedFiles.agentId, agentId),
				inArray(
					chatsAgentSeedFiles.path,
					seeds.map((seed) => seed.path),
				),
			),
		);
	}
	return box;
}

/**
 * Stops the Dev's box now, unless a turn or background work of it still runs.
 * Under the Dev's row lock, so a turn claimed meanwhile wakes a fresh box.
 */
export async function stopUnlessWorking(
	deps: TurnDeps,
	agentId: string,
): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, agentId))
			.for("update");
		const [running] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(eq(chatsTurns.agentId, agentId), eq(chatsTurns.status, "running")),
			)
			.limit(1);
		if (running) return false;
		const works = await worksInBackground(tx, agentId);
		if (!works) await deps.boxes.stop(agentId);
		await tx
			.update(chatsAgents)
			.set(works ? { status: "idle" } : { status: "stopped", boxId: null })
			.where(eq(chatsAgents.id, agentId));
		return !works;
	});
}

/** Whether a command, monitor or helper of the Dev still works: each one's end brings a notice turn. */
async function worksInBackground(
	tx: Pick<typeof db, "select">,
	agentId: string,
): Promise<boolean> {
	const [[job], [helper]] = await Promise.all([
		tx
			.select({ id: chatsJobs.id })
			.from(chatsJobs)
			.where(
				and(eq(chatsJobs.agentId, agentId), eq(chatsJobs.status, "running")),
			)
			.limit(1),
		tx
			.select({ id: chatsHelpers.sessionId })
			.from(chatsHelpers)
			.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
			.where(
				and(
					eq(chatsSessions.agentId, agentId),
					eq(chatsHelpers.status, "running"),
				),
			)
			.limit(1),
	]);
	return Boolean(job || helper);
}

/**
 * Stops a box before its session ends, only when no other turn and no job
 * uses it and it is still the same box: a replacement would kill their
 * processes.
 */
async function stopExpiringBox(
	deps: TurnDeps,
	agentId: string,
	boxId: string,
	turnId: string,
): Promise<boolean> {
	return dbWs.transaction(async (tx) => {
		await tx
			.select({ id: chatsAgents.id })
			.from(chatsAgents)
			.where(eq(chatsAgents.id, agentId))
			.for("update");
		const [turn] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, agentId),
					eq(chatsTurns.status, "running"),
					ne(chatsTurns.id, turnId),
				),
			)
			.limit(1);
		if (turn) return false;
		if (await worksInBackground(tx, agentId)) return false;
		const box = await deps.boxes.status(agentId, { fresh: true });
		if (box?.id !== boxId) return false;
		await deps.boxes.stop(agentId);
		return true;
	});
}

/** Step 2: the Dev's box, woken if stopped, and `turn.started`. False when the box did not start. */
export async function wakeForTurn(
	deps: TurnDeps,
	turnId: string,
): Promise<boolean> {
	const turn = await findTurn(turnId);
	if (!turn) return false;
	let box: BoxAccess;
	try {
		box = await ensureBox(deps, turn.agentId, {
			onStart: () => setStatus(turn.agentId, turn, "waking"),
			replaceExpiringFor: turnId,
		});
	} catch (error) {
		console.error(`[chats] turn ${turnId}: the box did not start:`, error);
		await db
			.update(chatsTurns)
			.set({ error: "its box didn't start" })
			.where(eq(chatsTurns.id, turnId));
		return false;
	}
	await db
		.update(chatsTurns)
		.set({ boxId: box.boxId })
		.where(eq(chatsTurns.id, turnId));
	await setStatus(turn.agentId, turn, "running", { boxId: box.boxId });
	publishIn(turn, {
		type: "turn.started",
		...turnEvent(turn),
	});
	return true;
}

/**
 * The last line of a turn's header when the turn may answer in the chat: only
 * `reply` speaks there.
 */
export const REPLY_HINT =
	"To answer in the chat, call `reply` with your message (or run `dev reply \"<message>\"`). Keep it short: a sentence or two, about 60 words unless they asked for detail. If nothing here needs you, don't reply. Your final text isn't shown.";

/** How many cut-off messages a turn takes up again. Older ones have likely moved on. */
const INTERRUPTED_MAX = 5;

/** Leaves out the card for a task put back in its thread: it says nothing to a person there. */
const noCardInThread = ({ threadId }: Place, clientId: AnyPgColumn) =>
	threadId === null
		? undefined
		: or(isNull(clientId), notLike(clientId, ANY_TASK_CHANGE));

/**
 * Messages this Dev's turns in the chat were answering when a newer message
 * replaced them, since its last reply there. A replaced turn posts nothing,
 * so without this the restarted turn answers only the newest message.
 * Work that was stopped stays stopped, with the messages it took up again.
 * `runningSince`: when the turn that reads this began. What the Dev posted in
 * that turn is about its work, so it is no reply to what came meanwhile.
 */
async function interrupted(
	agentId: string,
	message: { id: string } & Place,
	runningSince: Date | null,
) {
	const reply = alias(chatsMessages, "last_reply");
	const started = alias(chatsTurns, "started_turn");
	const stopped = alias(chatsTurns, "stopped_turn");
	const lastReplyAt = db
		.select({ at: sql`max(${reply.createdAt})` })
		.from(reply)
		.where(
			and(
				inPlace(reply, message),
				eq(reply.authorAgentId, agentId),
				// A trigger's event is posted as the Dev.
				isNull(reply.automationRunId),
				noCardInThread(message, reply.clientId),
				// A message sent here from the main conversation starts a turn: it is no reply.
				notExists(
					db
						.select({ id: started.id })
						.from(started)
						.where(eq(started.messageId, reply.id)),
				),
			),
		);
	const rows = await db
		.select({
			turnId: chatsTurns.id,
			text: chatsMessages.text,
			sender: users,
			dev: chatsMessages.authorAgentId,
		})
		.from(chatsTurns)
		.innerJoin(chatsMessages, eq(chatsMessages.id, chatsTurns.messageId))
		.leftJoin(users, eq(users.id, chatsMessages.authorId))
		.where(
			and(
				eq(chatsTurns.agentId, agentId),
				inPlace(chatsTurns, message),
				eq(chatsTurns.superseded, true),
				or(isNull(chatsTurns.joinedTurnId), isNull(chatsTurns.startedAt)),
				isNull(chatsTurns.taskId),
				ne(chatsMessages.id, message.id),
				notExists(
					db
						.select({ id: stopped.id })
						.from(stopped)
						.where(
							and(
								eq(stopped.agentId, agentId),
								inPlace(stopped, message),
								eq(stopped.stopReason, "cancelled"),
								isNotNull(stopped.messageId),
								gte(stopped.createdAt, chatsTurns.createdAt),
							),
						),
				),
				sql`${chatsMessages.createdAt} > least(coalesce((${lastReplyAt}), '-infinity'::timestamptz), ${runningSince?.toISOString() ?? "infinity"}::timestamptz)`,
			),
		)
		.orderBy(asc(chatsMessages.createdAt));
	return rows.slice(-INTERRUPTED_MAX).map((row) => ({
		turnId: row.turnId,
		from: row.sender
			? toUser(row.sender).displayName
			: row.dev
				? "sent from the chat's main conversation"
				: "someone",
		text: row.text,
	}));
}

/** Whether this Dev wrote one of the few messages before this one, a moment ago. */
async function spokeJustBefore(
	agentId: string,
	message: typeof chatsMessages.$inferSelect,
): Promise<boolean> {
	const before = await db
		.select({
			agentId: chatsMessages.authorAgentId,
			createdAt: chatsMessages.createdAt,
		})
		.from(chatsMessages)
		.where(
			and(
				inPlace(chatsMessages, message),
				lt(chatsMessages.createdAt, message.createdAt),
			),
		)
		.orderBy(desc(chatsMessages.createdAt))
		.limit(4);
	return before.some(
		(row) =>
			row.agentId === agentId &&
			message.createdAt.getTime() - row.createdAt.getTime() <= 10 * 60_000,
	);
}

/**
 * A new message's turn: where and from whom, whether this Dev was mentioned
 * or why it was picked, when, then the message with mentions as names. Null
 * when the message is gone.
 */
async function messageTurnText(
	turn: Pick<
		TurnRow,
		"messageId" | "agentId" | "userId" | "groupId" | "threadId"
	>,
	devs: Promise<RosterDev[]> = loadRoster(turn.groupId),
	/** When the running turn that reads it began; that turn says itself how to answer. */
	runningSince: Date | null = null,
) {
	if (!turn.messageId) return null;
	const [[row], roster, people, cut] = await Promise.all([
		db
			.select({ message: chatsMessages, author: users, chat: chatsGroups })
			.from(chatsMessages)
			.innerJoin(chatsGroups, eq(chatsGroups.id, chatsMessages.groupId))
			.leftJoin(users, eq(users.id, chatsMessages.authorId))
			.where(eq(chatsMessages.id, turn.messageId)),
		devs,
		db
			.select({ user: users })
			.from(chatsGroupMembers)
			.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
			.where(eq(chatsGroupMembers.groupId, turn.groupId)),
		interrupted(
			turn.agentId,
			{
				id: turn.messageId,
				groupId: turn.groupId,
				threadId: turn.threadId,
			},
			runningSince,
		),
	]);
	if (!row) return null;
	const names = new Map<string, string>([
		...roster.map((dev) => [dev.id, dev.name] as const),
		...people.map(({ user }) => [user.id, toUser(user).displayName] as const),
	]);
	let mentions: string | null = null;
	let why: string | null = null;
	const fromDev = row.message.authorAgentId;
	if (fromDev) {
		why = "it was sent to this thread for you to act on";
	} else if (row.chat.kind !== "direct") {
		const mentioned = resolveMentions(
			row.message.text,
			mentionableDevs(roster, row.message.authorId),
		).ids;
		const me = mentioned.includes(turn.agentId);
		const others = roster
			.filter((dev) => dev.id !== turn.agentId && mentioned.includes(dev.id))
			.map((dev) => dev.name);
		mentions = [...(me ? ["you"] : []), ...others].join(", ") || null;
		if (!me) {
			why = turn.threadId
				? "not mentioned; this thread is yours to answer. When people are talking to each other, don't reply"
				: (await spokeJustBefore(turn.agentId, row.message))
					? "not mentioned, but it follows your reply here a moment ago. Reply only if it asks something of you; when people are talking to each other, don't reply"
					: "not mentioned; picked as the Dev best placed to answer";
		}
	}
	const header = turnHeader("New message", [
		[
			"Chat",
			row.chat.kind === "direct"
				? `your 1:1 with ${people.map(({ user }) => toUser(user).displayName).join(", ") || "its owner"}`
				: `the group "${row.chat.title}"`,
		],
		[
			"From",
			fromDev
				? [
						fromDev === turn.agentId
							? "you, from the chat's main conversation"
							: `${names.get(fromDev) ?? "a Dev"}, a Dev in this chat`,
						...(turn.userId
							? [`for ${names.get(turn.userId) ?? "someone"}`]
							: []),
					].join(", ")
				: row.author
					? toUser(row.author).displayName
					: "someone",
		],
		messageIdField(row.message.id),
		["Mentions", mentions],
		["Why you", why],
		["Time", formatTime(row.message.createdAt)],
	]);
	const body = textWithFile(
		renderMentions(row.message.text, (ref) => names.get(ref.id) ?? "someone"),
		(await sharedFiles([row.message])).get(row.message.fileId ?? ""),
	);
	const unanswered = cut.length
		? `\n\nYour turns for these earlier messages were cut off by newer ones before you replied. Answer them too, in the same reply:\n${cut
				.map(
					(entry) =>
						`- ${entry.from}: ${renderMentions(entry.text, (ref) => names.get(ref.id) ?? "someone")}`,
				)
				.join("\n")}`
		: "";
	return {
		userId: row.message.authorId ?? turn.userId,
		text: `${runningSince ? header : `${header}\n${REPLY_HINT}`}\n\n${body}${unanswered}`,
		body,
		replaced: cut.map((entry) => entry.turnId),
	};
}

/** A message in a thread as the turn that runs there reads it; `replaced`: the turns of earlier messages that its text has too. */
export async function joinedMessage(
	turn: Pick<TurnRow, "messageId" | "agentId" | "userId"> & Place,
	runningSince: Date,
): Promise<{ text: string; body: string; replaced: string[] } | null> {
	return messageTurnText(turn, undefined, runningSince);
}

/**
 * Whether the runner asks the turn once, when it ends with words but no
 * reply, if they were meant for the chat: a 1:1's turn, and a group's when
 * the Dev was mentioned or the thread is its own. Otherwise the Dev is overhearing people, and its
 * final text is why it stays quiet.
 */
async function checksReply(turn: TurnRow): Promise<boolean> {
	const [group] = await db
		.select({ kind: chatsGroups.kind })
		.from(chatsGroups)
		.where(eq(chatsGroups.id, turn.groupId));
	if (group?.kind === "direct" || !turn.messageId) return true;
	if (turn.threadId && (await devOfThread(turn.threadId)) === turn.agentId)
		return true;
	const [message] = await db
		.select({ text: chatsMessages.text, authorId: chatsMessages.authorId })
		.from(chatsMessages)
		.where(eq(chatsMessages.id, turn.messageId));
	if (!message) return false;
	const mentionable = mentionableDevs(
		await loadRoster(turn.groupId),
		message.authorId,
	);
	return resolveMentions(message.text, mentionable).ids.includes(turn.agentId);
}

/**
 * Whether the turn is in a 1:1 between a Dev and its owner. Never a group
 * turn, and never a group's Dev, which has no owner.
 */
async function isOwnerOneToOne(turn: TurnRow): Promise<boolean> {
	if (turn.parentTurnId) return false;
	const [row] = await db
		.select({ kind: chatsGroups.kind })
		.from(chatsAgents)
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, turn.groupId),
				eq(chatsGroupMembers.userId, chatsAgents.ownerUserId),
			),
		)
		.innerJoin(chatsGroups, eq(chatsGroups.id, turn.groupId))
		.where(eq(chatsAgents.id, turn.agentId));
	return row?.kind === "direct";
}

/**
 * Whether another Dev asks this one something in a chat its owner is in. Not
 * when the asker was added from the directory: its instructions are someone
 * else's, not the group's or a member's, so it gets no owner's notes.
 */
async function isDevAsk(turn: TurnRow): Promise<boolean> {
	if (!turn.parentTurnId) return false;
	const [asker] = await db
		.select({ kind: chatsAgents.kind })
		.from(chatsTurns)
		.innerJoin(chatsAgents, eq(chatsAgents.id, chatsTurns.agentId))
		.where(eq(chatsTurns.id, turn.parentTurnId));
	if (asker?.kind === "added") return false;
	const [row] = await db
		.select({ id: chatsAgents.id })
		.from(chatsAgents)
		.innerJoin(
			chatsGroupMembers,
			and(
				eq(chatsGroupMembers.groupId, turn.groupId),
				eq(chatsGroupMembers.userId, chatsAgents.ownerUserId),
			),
		)
		.where(eq(chatsAgents.id, turn.agentId));
	return row !== undefined;
}

/**
 * One Dev's question to another that is in the same chat. The asked Dev runs
 * a turn of its own and its final text comes back to the asker only: it does
 * not post in the chat.
 */
export async function askDev(
	deps: TurnDeps,
	asker: {
		turnId: string;
		agentId: string;
		userId: string | null;
	} & Place,
	target: string,
	question: string,
): Promise<string> {
	const roster = await loadRoster(asker.groupId);
	const others = roster.filter((dev) => dev.id !== asker.agentId);
	const wanted = target.trim().toLowerCase();
	const named = others.filter(
		(dev) => dev.id === wanted || dev.name.toLowerCase() === wanted,
	);
	const [asked] = named;
	if (!asked) throw new AskError(404, "That Dev isn't in this chat");
	if (named.length > 1) {
		throw new AskError(
			409,
			`Several Devs here are called "${target}". Ask one by its id: ${named.map((dev) => dev.id).join(", ")}`,
		);
	}
	const [[group], people] = await Promise.all([
		db
			.select({ kind: chatsGroups.kind, title: chatsGroups.title })
			.from(chatsGroups)
			.where(eq(chatsGroups.id, asker.groupId)),
		db
			.select({ user: users })
			.from(chatsGroupMembers)
			.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
			.where(eq(chatsGroupMembers.groupId, asker.groupId)),
	]);
	const from = roster.find((dev) => dev.id === asker.agentId)?.name ?? "A Dev";
	const header = turnHeader(`Question from ${from}, a Dev in this chat`, [
		[
			"Chat",
			group?.kind === "direct"
				? `your 1:1 with ${people.map(({ user }) => toUser(user).displayName).join(", ")}`
				: `the group "${group?.title ?? ""}"`,
		],
		["Time", formatTime(nowOf(deps))],
	]);
	const runtime = await runtimeIn(deps, asked.id, asker);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			runtime,
			agentId: asked.id,
			groupId: asker.groupId,
			threadId: asker.threadId,
			prompt: `${header}\n\n${question}\n\nAnswer in plain text as your final message, as briefly as you can; it is passed back to them, not posted in the chat. Don't post in the chat either (no reply, no updates).`,
			userId: asker.userId,
			parentTurnId: asker.turnId,
			startedBy: "ask",
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("The question was not stored");
	const run = await startRun(deps, turn.id);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const outcome = await Promise.race([
		run.outcome(),
		new Promise<null>((resolve) => {
			timer = setTimeout(
				() => resolve(null),
				deps.askAnswerMs ?? ASK_ANSWER_MS,
			);
		}),
	]).finally(() => clearTimeout(timer));
	if (!outcome) {
		// Nobody waits for the answer any more: the asked turn ends as a superseded one does.
		const [left] = await db
			.update(chatsTurns)
			.set({ superseded: true, stopReason: firstStopReason("cancelled") })
			.where(and(eq(chatsTurns.id, turn.id), ne(chatsTurns.status, "ended")))
			.returning({ status: chatsTurns.status });
		if (left) {
			await (left.status === "running"
				? deps.turnRuns.settled(turn.id)
				: deps.turnRuns.free(turn.id));
		}
		throw new AskError(504, "That Dev is taking long; ask again later");
	}
	if ("answer" in outcome) return outcome.answer;
	if ("busy" in outcome)
		throw new AskError(409, "That Dev is busy; try again in a bit");
	throw new Error(
		"error" in outcome ? outcome.error : "the question was cancelled",
	);
}

/**
 * The first turn of a Dev someone just got from the directory: it knows its
 * job already, so it says hello as that. `groupTitle` is set when it was
 * added to a group.
 */
export async function enqueueInstalledTurn(
	deps: TurnDeps,
	input: {
		agentId: string;
		groupId: string;
		userId: string;
		byName: string;
		devName: string;
		listingName: string;
		example: string | undefined;
		groupTitle: string | null;
	},
): Promise<string> {
	const from = `the Dev directory: ${input.listingName}`;
	const header = `${
		input.groupTitle
			? turnHeader("Added to the group", [
					["Chat", `the group "${input.groupTitle}"`],
					["Added by", input.byName],
					["Installed from", from],
					["Time", formatTime(nowOf(deps))],
				])
			: turnHeader(HELLO_TITLES.dev, [
					["Chat", `your 1:1 with ${input.byName}`],
					["Installed from", from],
					["Time", formatTime(nowOf(deps))],
				])
	}\n${REPLY_HINT}`;
	const said = input.groupTitle
		? `${input.byName} just added you to this group from the Dev directory, and this is your first message here. Your instructions are in your AGENTS.md: follow them. Say hello to everyone as ${input.devName} in a line or two: what you'll do for the group, and how to ask you (mention you, like "@${input.devName} ${input.example ?? "help"}"). Warm and short.`
		: `${input.byName} just got you from the Dev directory, and this is your first message to them. Your instructions are in your AGENTS.md: follow them. Say hello as ${input.devName} in a line or two: what you'll do for them, and one thing to try (like "${input.example ?? "ask me anything"}"). Warm and short, not a list of features.`;
	const runtime = await runtimeForTurn(deps, input.agentId);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			runtime,
			agentId: input.agentId,
			groupId: input.groupId,
			userId: input.userId,
			prompt: `${header}\n\n${said}`,
			startedBy: input.groupTitle ? "added" : "hello",
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("The first turn was not stored");
	await startRun(deps, turn.id);
	return turn.id;
}

/**
 * A new Dev's or a new group's first turn: the Dev opens the chat. In a 1:1
 * it asks what its owner wants it for, and their answer is what it keeps as
 * its instructions. `groupTitle` is set for a new group's own Dev.
 */
export async function enqueueHelloTurn(
	deps: TurnDeps,
	input: {
		agentId: string;
		groupId: string;
		userId: string;
		byName: string;
		devName: string;
		description: string;
		groupTitle: string | null;
	},
): Promise<string> {
	const time: [string, string] = ["Time", formatTime(nowOf(deps))];
	const header = `${
		input.groupTitle
			? turnHeader(HELLO_TITLES.group, [
					["Chat", `the group "${input.groupTitle}"`],
					["Made by", input.byName],
					time,
				])
			: turnHeader("New Dev", [
					["Chat", `your 1:1 with ${input.byName}`],
					[
						"You are",
						input.description
							? `${input.devName}: ${input.description}`
							: input.devName,
					],
					time,
				])
	}\n${REPLY_HINT}`;
	const said = input.groupTitle
		? `${input.byName} just made this group, and you're its own Dev: this is its first message, yours. Say hello to the group as yourself: in a line or two, who you are, what you'll do for a group like this (read it from "${input.groupTitle}"), and how to ask you (mention you, like "@${input.devName} …"). People may still be joining. Warm and short, not a list of features; no question yet.`
		: `${input.byName} just made you, and this is the chat's first message: yours. Say hello as yourself: greet ${input.byName} by name, say in a line who you are and how you'll help, then ask one question about what they'd like first. Two or three short sentences, not a list of what you can do. Use the \`question\` tool only if offering a few choices really helps; otherwise just reply. When they answer, keep what they want in your AGENTS.md and confirm briefly.`;
	const runtime = await runtimeForTurn(deps, input.agentId);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			runtime,
			agentId: input.agentId,
			groupId: input.groupId,
			userId: input.userId,
			prompt: `${header}\n\n${said}`,
			startedBy: "hello",
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("The first turn was not stored");
	await startRun(deps, turn.id);
	return turn.id;
}

/** A box that cannot say counts as idle, so it is not kept forever. */
const boxBusy = (deps: TurnDeps, box: Box) =>
	deps.runner.busy(box).catch((error: unknown) => {
		console.error(
			`[chats] box ${box.id} did not say whether it is busy:`,
			error,
		);
		return false;
	});

const NOTICE_TITLE = "Background notice";
const BACKGROUND_LEAD =
	"Work you ran in the background ended (a system notice, not a message from anyone in the chat). Tell the chat what came of it if they're waiting on it; if it failed, say so and what you'll do.";

/**
 * Work a Dev left running in a chat or a thread ended while no turn ran there: the
 * runner's notices, as a turn that may reply.
 */
export async function enqueueNoticeTurn(
	deps: TurnDeps,
	claims: { agentId: string; userId: string | null } & Place,
	notices: string,
	runtimeRead: Promise<TurnRuntime> = runtimeIn(deps, claims.agentId, claims),
	lead: string | null = BACKGROUND_LEAD,
): Promise<void> {
	const header = `${turnHeader(NOTICE_TITLE, [["Time", formatTime(nowOf(deps))]])}\n${REPLY_HINT}`;
	const runtime = await runtimeRead;
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			runtime,
			agentId: claims.agentId,
			groupId: claims.groupId,
			threadId: claims.threadId,
			userId: claims.userId,
			prompt: [header, lead, notices]
				.filter((part) => part !== null)
				.join("\n\n"),
			startedBy: "notice",
		})
		.returning();
	if (!turn) throw new Error("The notice was not stored");
	await startQueued(deps, turn);
}

type QuestionRow = typeof chatsQuestions.$inferSelect;

/** A form's answers for the Dev, each under its question. */
const formAnswered = (question: QuestionRow) =>
	question.parts
		.map((part, index) => {
			const answer = question.answers?.[index] ?? { picked: [], typed: null };
			const lines = [
				...(answer.picked.length
					? [`  Chose: ${answer.picked.join(", ")}`]
					: []),
				...(answer.typed ? [`  Wrote: ${answer.typed}`] : []),
			];
			return [
				`${index + 1}. ${part.title}`,
				...(lines.length ? lines : ["  (no answer)"]),
			].join("\n");
		})
		.join("\n");

/**
 * The answer to a question the Dev stopped waiting on: its turn ended, so
 * the answer comes as a turn of its own where it was asked.
 */
export async function enqueueAnswerTurn(
	deps: TurnDeps,
	question: QuestionRow,
	by: { id: string; name: string },
): Promise<void> {
	if (!question.agentId) return;
	const header = `${turnHeader("Answer to your question", [
		["From", by.name],
		["Time", formatTime(question.answeredAt ?? question.createdAt)],
	])}\n${REPLY_HINT}`;
	const said =
		question.kind === "form"
			? `${by.name} answered your questions:\n${formAnswered(question)}`
			: `You asked: ${question.title}\n${
					question.kind === "confirm"
						? `${by.name} said ${question.answer}`
						: question.kind === "input" || question.typed
							? `${by.name} wrote: ${question.answer}`
							: `${by.name} chose: ${question.answer}`
				}`;
	const runtime = await runtimeIn(deps, question.agentId, question);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: question.agentId,
			groupId: question.groupId,
			threadId: question.threadId,
			userId: by.id,
			prompt: `${header}\n\n${said}`,
			runtime,
			startedBy: "answer",
		})
		.returning();
	if (!turn) throw new Error("The answer was not stored");
	await startQueued(deps, turn);
}

/** An automation run for a Dev: a turn in the chat the automation names, or in the thread of its event, behind any turn running there. */
export async function enqueueAutomationTurn(
	deps: TurnDeps,
	input: {
		agentId: string;
		groupId: string;
		threadId?: string | null;
		userId: string | null;
		prompt: string;
		automationRunId: string;
	},
): Promise<string> {
	const runtime = await runtimeIn(deps, input.agentId, {
		threadId: input.threadId ?? null,
	});
	const [turn] = await db
		.insert(chatsTurns)
		.values({ ...input, runtime, startedBy: "automation" })
		.onConflictDoNothing({
			target: chatsTurns.automationRunId,
			where: sql`${chatsTurns.automationRunId} is not null`,
		})
		.returning();
	if (!turn) {
		const [made] = await db
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(eq(chatsTurns.automationRunId, input.automationRunId));
		if (!made) throw new Error("The automation's turn was not stored");
		return made.id;
	}
	await startQueued(deps, turn);
	return turn.id;
}

/** A trigger's event started or ended. */
function publishRunChanged(turn: TurnRow) {
	if (turn.automationRunId || turn.startedBy === "task_comment")
		publishAutomationsChanged(turn.groupId);
}

/** A turn ended while waiting on a question: nobody will act on its answer. */
const closeTurnQuestions = (turnId: string) =>
	closeQuestions(
		and(
			eq(chatsQuestions.turnId, turnId),
			eq(chatsQuestions.turnWaiting, true),
		),
	);

async function closeQuestions(which: SQL | undefined) {
	const closed = await db
		.update(chatsQuestions)
		.set({ status: "cancelled" })
		.where(and(which, eq(chatsQuestions.status, "open")))
		.returning();
	for (const question of closed) {
		publishIn(question, {
			type: "question.closed",
			groupId: question.groupId,
			question: toQuestion(question),
		});
	}
}

/** Why a question to another Dev was refused, with the status the box hears. */
export class AskError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}
}

/** The Dev has been given the chat up to now: it has seen it. A thread shows no reads. */
async function markAgentRead(agentId: string, { groupId, threadId }: Place) {
	if (threadId !== null) return;
	const [latest] = await db
		.select({ id: chatsMessages.id, createdAt: chatsMessages.createdAt })
		.from(chatsMessages)
		.where(inPlace(chatsMessages, { groupId, threadId }))
		.orderBy(desc(chatsMessages.createdAt), desc(chatsMessages.id))
		.limit(1);
	if (!latest) return;
	const [read] = await db
		.insert(chatsAgentReads)
		.values({
			agentId,
			groupId,
			lastReadMessageId: latest.id,
			lastReadMessageAt: latest.createdAt,
		})
		.onConflictDoUpdate({
			target: [chatsAgentReads.agentId, chatsAgentReads.groupId],
			set: {
				lastReadMessageId: latest.id,
				lastReadMessageAt: latest.createdAt,
				lastReadAt: sql`now()`,
			},
			setWhere: sql`(${chatsAgentReads.lastReadMessageAt}, ${chatsAgentReads.lastReadMessageId}) < (excluded.last_read_message_at, excluded.last_read_message_id)`,
		})
		.returning();
	if (!read) return;
	publishChats(chatsGroupChannel(groupId), {
		type: "chat.read",
		groupId,
		userId: null,
		devId: agentId,
		messageId: read.lastReadMessageId,
		messageAt: read.lastReadMessageAt.toISOString(),
		at: read.lastReadAt.toISOString(),
	});
}

/** A chat's or a thread's latest messages as a Dev reads them, oldest first, and the people and Devs in the chat. */
export async function chatForDev(place: Place, limit: number) {
	const { groupId } = place;
	const [roster, people, rows] = await Promise.all([
		loadRoster(groupId),
		db
			.select({ user: users, role: chatsGroupMembers.role })
			.from(chatsGroupMembers)
			.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
			.where(eq(chatsGroupMembers.groupId, groupId)),
		db
			.select({ message: chatsMessages, author: users, agent: chatsAgents })
			.from(chatsMessages)
			.leftJoin(users, eq(users.id, chatsMessages.authorId))
			.leftJoin(chatsAgents, eq(chatsAgents.id, chatsMessages.authorAgentId))
			.where(inPlace(chatsMessages, place))
			.orderBy(desc(chatsMessages.createdAt))
			.limit(limit),
	]);
	const names = new Map<string, string>([
		...roster.map((dev) => [dev.id, dev.name] as const),
		...people.map(({ user }) => [user.id, toUser(user).displayName] as const),
	]);
	const shared = await sharedFiles(rows.map(({ message }) => message));
	return {
		people: people.map(({ user, role }) => ({
			id: user.id,
			name: toUser(user).displayName,
			role,
		})),
		devs: roster,
		messages: rows.reverse().map(({ message, author, agent }) => ({
			id: message.id,
			author: agent?.name ?? (author ? toUser(author).displayName : "note"),
			text: textWithFile(
				renderMentions(message.text, (ref) => names.get(ref.id) ?? "someone"),
				shared.get(message.fileId ?? ""),
			),
			at: message.createdAt.toISOString(),
		})),
	};
}

/** How many messages before the turn's own a Dev is given. */
const RECENT_MESSAGES = 20;
const LINE_MAX = 600;

/**
 * The chat around a turn: the latest messages before the turn's own, oldest
 * first, each `seen` when an earlier turn of this Dev here started after it
 * or read it while it ran, and who is in the chat.
 */
async function turnChat(
	turn: TurnRow,
	devs: Promise<RosterDev[]> = loadRoster(turn.groupId),
): Promise<TurnStart["chat"]> {
	const [roster, [previous], joined, rows] = await Promise.all([
		devs,
		db
			.select({ startedAt: chatsTurns.startedAt })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, turn.agentId),
					inPlace(chatsTurns, turn),
					ne(chatsTurns.id, turn.id),
					isNull(chatsTurns.joinedTurnId),
					isNotNull(chatsTurns.startedAt),
				),
			)
			.orderBy(desc(chatsTurns.startedAt))
			.limit(1),
		turn.threadId === null
			? []
			: db
					.select({ messageId: chatsTurns.messageId })
					.from(chatsTurns)
					.where(
						and(
							eq(chatsTurns.agentId, turn.agentId),
							inPlace(chatsTurns, turn),
							isNotNull(chatsTurns.joinedTurnId),
							isNotNull(chatsTurns.startedAt),
							isNotNull(chatsTurns.messageId),
						),
					),
		db
			.select({ message: chatsMessages, author: users, agent: chatsAgents })
			.from(chatsMessages)
			.leftJoin(users, eq(users.id, chatsMessages.authorId))
			.leftJoin(chatsAgents, eq(chatsAgents.id, chatsMessages.authorAgentId))
			.where(
				and(
					inPlace(chatsMessages, turn),
					turn.messageId ? ne(chatsMessages.id, turn.messageId) : undefined,
				),
			)
			.orderBy(desc(chatsMessages.createdAt))
			.limit(RECENT_MESSAGES),
	]);
	const lent = await lentPlugins(
		roster.filter((dev) => ownedByGroup(dev)).map((dev) => dev.id),
	);
	const names = new Map(roster.map((dev) => [dev.id, dev.name]));
	const seenBefore = previous?.startedAt ?? null;
	const readWhileRunning = new Set(joined.map((row) => row.messageId));
	const recentFiles = await sharedFiles(rows.map(({ message }) => message));
	return {
		roster: roster
			.map(
				(dev) =>
					`- ${dev.name} (${[
						`${dev.kind} Dev`,
						...(mayUseParadev(dev) ? ["can act in Paradev for its owner"] : []),
						...(devPlugins(dev).length
							? [`has its owner's ${devPlugins(dev).join(", ")}`]
							: []),
						...lent
							.filter(({ agentId }) => agentId === dev.id)
							.map(({ app, userName }) =>
								app === PARADEV_APP
									? `can act in Paradev as ${userName}`
									: `has ${userName}'s ${app}`,
							),
					].join(", ")})`,
			)
			.join("\n"),
		recent: rows.reverse().map(({ message, author, agent }) => {
			const who = agent?.name ?? (author ? toUser(author).displayName : "note");
			const said = textWithFile(
				renderMentions(message.text, (ref) => names.get(ref.id) ?? "someone"),
				recentFiles.get(message.fileId ?? ""),
			);
			return {
				line: `- ${who}: ${said.length > LINE_MAX ? `${said.slice(0, LINE_MAX - 1)}…` : said}`,
				// What the Dev itself posted, it has seen: its session wrote it.
				seen:
					message.authorAgentId === turn.agentId ||
					readWhileRunning.has(message.id) ||
					(seenBefore !== null && message.createdAt < seenBefore),
			};
		}),
	};
}

async function appsFor(agentId: string) {
	const [row] = await db
		.select({ agent: chatsAgents, owner: users })
		.from(chatsAgents)
		.leftJoin(users, eq(users.id, chatsAgents.ownerUserId))
		.where(eq(chatsAgents.id, agentId));
	if (!row) return [];
	if (ownedByGroup(row.agent))
		return lentTurnApps(await lentPlugins([agentId]), env.NEXT_PUBLIC_WEB_URL);
	return turnApps(
		row.agent,
		row.owner ? toUser(row.owner).displayName : null,
		env.NEXT_PUBLIC_WEB_URL,
	);
}

/** What a turn says to the Dev: its message, task or prompt, and who it acts for. */
async function turnText(
	deps: TurnDeps,
	turn: TurnRow,
	devs?: Promise<RosterDev[]>,
) {
	return turn.messageId
		? await messageTurnText(turn, devs)
		: turn.taskId
			? await taskTurnText(turn.taskId, turn.threadId, nowOf(deps))
			: turn.prompt
				? {
						text: (await attentionTurnText(turn, nowOf(deps))) ?? turn.prompt,
						userId: turn.userId,
					}
				: null;
}

/** Step 3: hands the turn to the runner. False when there is nothing to run or the box refused it. */
export async function startTurn(
	deps: TurnDeps,
	turnId: string,
): Promise<boolean> {
	const turn = await findTurn(turnId);
	if (!turn || turn.superseded) return false;
	const prompt = await turnText(deps, turn);
	if (!prompt) return false;
	try {
		const box = await deps.boxes.status(turn.agentId);
		if (!box) throw new Error("its box stopped");
		await db
			.update(chatsTurns)
			.set({ userId: prompt.userId })
			.where(eq(chatsTurns.id, turnId));
		const [checkReply, ownerOneToOne, devAsk, apps, chat] = await Promise.all([
			turn.parentTurnId || turn.taskId || turn.automationRunId
				? false
				: checksReply(turn),
			isOwnerOneToOne(turn),
			isDevAsk(turn),
			appsFor(turn.agentId),
			turnChat(turn),
		]);
		// Before the box has the turn, so the Dev's first look at its task finds it in progress.
		if (turn.taskId) await markTaskStarted(turn.taskId, turn.agentId);
		await deps.runner.start(box, {
			turnId,
			agentId: turn.agentId,
			groupId: turn.groupId,
			sessionId: turn.groupId,
			text: prompt.text,
			checkReply,
			ownerOneToOne,
			devAsk,
			apps,
			chat,
		});
		await markAgentRead(turn.agentId, turn).catch((error: unknown) =>
			console.error(`[chats] turn ${turnId}: the read was not stored:`, error),
		);
		return true;
	} catch (error) {
		console.error(`[chats] turn ${turnId} did not start:`, error);
		await db
			.update(chatsTurns)
			.set({ error: shortReason(error) })
			.where(eq(chatsTurns.id, turnId));
		return false;
	}
}

/**
 * A function turn's input: its text and the chat around it. Null when there
 * is nothing to run; "superseded" when a newer message replaced the turn. Without `text`, only the turn: a step that goes on from
 * the last one sends the resume note instead.
 */
export async function functionTurnInput(
	deps: TurnDeps,
	turnId: string,
	opts: { text: boolean } = { text: true },
) {
	const turn = await findTurn(turnId);
	if (!turn || turn.superseded) return "superseded" as const;
	if (turn.status !== "running") return null;
	if (!opts.text)
		return { turn, text: null, userId: turn.userId, chat: undefined };
	const devs = loadRoster(turn.groupId);
	const [prompt, chat, note, taskNote] = await Promise.all([
		turnText(deps, turn, devs),
		turnChat(turn, devs),
		turn.threadId ? threadNote(turn.threadId) : null,
		turn.threadId && !turn.taskId ? threadTaskNote(turn.threadId) : null,
	]);
	if (!prompt) return null;
	const text = [prompt.text, note, taskNote].filter(Boolean).join("\n\n");
	return { turn, text, userId: prompt.userId, chat };
}

/**
 * A function turn's first step: what `wakeForTurn` and `startTurn` record
 * for a box turn, without the box. The Dev runs, and the chat hears the turn
 * started.
 */
export async function beginFunctionTurn(
	turn: TurnRow,
	userId: string | null,
): Promise<void> {
	const running = async () => {
		await setStatus(turn.agentId, turn, "running");
		publishRunChanged(turn);
		publishIn(turn, {
			type: "turn.started",
			...turnEvent(turn),
		});
	};
	await Promise.all([
		db.update(chatsTurns).set({ userId }).where(eq(chatsTurns.id, turn.id)),
		turn.taskId ? markTaskStarted(turn.taskId, turn.agentId) : null,
		running(),
		markAgentRead(turn.agentId, turn).catch((error: unknown) =>
			console.error(`[chats] turn ${turn.id}: the read was not stored:`, error),
		),
	]);
}

/** A function turn's step started the Dev's box: the turn and the Dev name it. */
export async function boxForFunctionTurn(
	turn: Pick<TurnRow, "id" | "agentId" | "groupId" | "threadId">,
	boxId: string,
) {
	await Promise.all([
		db.update(chatsTurns).set({ boxId }).where(eq(chatsTurns.id, turn.id)),
		setStatus(turn.agentId, turn, "running", { boxId }),
	]);
}

/** A function turn's last step: how it ended, as the runner's callback records it for a box turn. */
export async function settleFunctionTurn(
	deps: TurnDeps,
	turnId: string,
	result: { error?: string; answer?: string },
): Promise<void> {
	await db
		.update(chatsTurns)
		.set({
			settledAt: nowOf(deps),
			answer: result.answer ?? null,
			...(result.error ? { error: shortReason(result.error) } : {}),
		})
		.where(
			and(
				eq(chatsTurns.id, turnId),
				eq(chatsTurns.status, "running"),
				isNull(chatsTurns.settledAt),
			),
		);
}

/**
 * A Dev's message in its turn's chat: the only way it speaks. Ignored when
 * the turn is no longer running or a newer message replaced it. `endsTurn`
 * marks its reply, which ends the turn's live view.
 */
/** A message of the chat or the thread by the short id a turn's input names (`#1a2b3c4d`); null when none or more than one has it. */
async function quotedMessageId(
	place: Place,
	replyTo: string | undefined,
): Promise<string | null> {
	const prefix = replyTo
		?.trim()
		.match(/^#?([0-9a-f][0-9a-f-]{7,35})$/i)?.[1]
		?.toLowerCase();
	const range = prefix ? messageIdRange(prefix) : null;
	if (!range) return null;
	const rows = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(
			and(inPlace(chatsMessages, place), between(chatsMessages.id, ...range)),
		)
		.limit(2);
	return rows.length === 1 ? (rows[0]?.id ?? null) : null;
}

export async function postDevMessage(
	claims: { turnId: string; agentId: string; groupId: string },
	input: {
		text: string;
		endsTurn: boolean;
		toolCallId?: string;
		replyTo?: string;
	},
): Promise<boolean | "task"> {
	const posted = (match: SQL) =>
		db
			.select({ id: chatsMessages.id })
			.from(chatsMessages)
			.where(and(eq(chatsMessages.turnId, claims.turnId), match))
			.limit(1)
			.then(([row]) => row !== undefined);
	const [turn, devs, people, postedByCall] = await Promise.all([
		findTurn(claims.turnId),
		loadRoster(claims.groupId),
		db
			.select({ user: users })
			.from(chatsGroupMembers)
			.innerJoin(users, eq(users.id, chatsGroupMembers.userId))
			.where(eq(chatsGroupMembers.groupId, claims.groupId)),
		input.toolCallId
			? posted(eq(chatsMessages.toolCallId, input.toolCallId))
			: null,
	]);
	if (
		!turn ||
		turn.agentId !== claims.agentId ||
		turn.groupId !== claims.groupId ||
		turn.status !== "running" ||
		turn.superseded ||
		turn.parentTurnId
	) {
		return false;
	}
	if (turn.taskId && input.endsTurn) return "task";
	const text = writeMentionTokens(input.text, {
		devs,
		people: people.map(({ user }) => ({
			id: user.id,
			name: toUser(user).displayName,
		})),
	});
	if (postedByCall ?? (await posted(eq(chatsMessages.text, text)))) return true;
	const replyToId = await quotedMessageId(turn, input.replyTo);
	const [message] = await db
		.insert(chatsMessages)
		.values({
			groupId: turn.groupId,
			threadId: turn.threadId,
			authorAgentId: turn.agentId,
			turnId: turn.id,
			text,
			...(input.toolCallId ? { toolCallId: input.toolCallId } : {}),
			...(replyToId ? { replyToId } : {}),
		})
		.onConflictDoNothing()
		.returning();
	if (!message) return input.toolCallId !== undefined;
	publishIn(turn, {
		type: "message.created",
		message: await messageView(message),
		task: null,
		...(input.endsTurn ? { endsTurn: true } : {}),
	});
	await Promise.all([touchThread(turn), followMentioned(message)]);
	return true;
}

/** As large as a stored trace gets; a larger one keeps its model and says the rest was dropped. */
const TRACE_BYTES_MAX = 256_000;

const boundedTrace = (trace: ChatsTurnTrace): ChatsTurnTrace =>
	JSON.stringify(trace).length > TRACE_BYTES_MAX
		? { model: trace.model, updates: [], truncated: true }
		: trace;

/** The runner's report that a turn settled. Records the answer or the error once, then wakes the turn's run. */
export async function settleTurn(
	deps: TurnDeps,
	claims: { turnId: string; agentId: string },
	result: { answer?: string; error?: string; trace?: ChatsTurnTrace },
): Promise<void> {
	await db
		.update(chatsTurns)
		.set({
			settledAt: nowOf(deps),
			answer: result.answer ?? null,
			...(result.trace ? { trace: boundedTrace(result.trace) } : {}),
			...(result.error ? { error: shortReason(result.error) } : {}),
		})
		.where(
			and(
				eq(chatsTurns.id, claims.turnId),
				eq(chatsTurns.agentId, claims.agentId),
				eq(chatsTurns.status, "running"),
				isNull(chatsTurns.settledAt),
			),
		);
	await deps.turnRuns.settled(claims.turnId);
}

/** Whether the runner's callback, or a newer message, already ended the wait. */
export async function isTurnSettled(turnId: string): Promise<boolean> {
	const turn = await findTurn(turnId);
	return (
		!turn ||
		turn.settledAt !== null ||
		turn.superseded ||
		turn.status === "ended"
	);
}

function outcomeOf(turn: TurnRow | null): TurnOutcome {
	if (!turn || turn.superseded) return { cancelled: true };
	if (turn.error) return { error: turn.error };
	return { answer: turn.answer ?? "" };
}

/**
 * After a turn of the Dev ended: idle when no other turn of it runs or waits,
 * stopped when its box is down and no other turn runs. The newer turn of a
 * replaced one waits, so the Dev stays working in that chat between the two.
 * Both are said in the main conversation, also after a thread's turn: they hold for the whole Dev.
 */
async function settleDevStatus(
	turn: Pick<TurnRow, "id" | "agentId" | "groupId">,
	{ boxUp, now }: { boxUp: boolean; now: Date },
) {
	const fresh = new Date(now.getTime() - STALE_TURN_MS);
	const others = await db
		.select({ status: chatsTurns.status })
		.from(chatsTurns)
		.where(
			and(
				eq(chatsTurns.agentId, turn.agentId),
				ne(chatsTurns.id, turn.id),
				or(
					and(
						eq(chatsTurns.status, "running"),
						gt(chatsTurns.startedAt, fresh),
					),
					and(
						eq(chatsTurns.status, "queued"),
						eq(chatsTurns.superseded, false),
						gt(chatsTurns.createdAt, fresh),
					),
				),
			),
		);
	const running = others.some((other) => other.status === "running");
	if (!boxUp && !running) {
		await setStatus(turn.agentId, mainOf(turn), "stopped", { boxId: null });
	} else if (others.length === 0) {
		await setStatus(turn.agentId, mainOf(turn), "idle", { lastActiveAt: now });
	}
}

/**
 * Step 4, however the turn went: stops it on the box if it never settled,
 * marks the Dev idle (stopped if its box never woke), publishes `turn.ended`,
 * lets the Dev's next queued turn go and schedules the idle stop. A turn that
 * failed leaves a note in the chat saying why. The events it took end with it
 * or go back to the queue.
 */
export async function finishTurn(
	deps: TurnDeps,
	turnId: string,
	opts: FinishOptions & {
		/** A retry of a finish whose first attempt may have ended the turn and then failed. */
		retried?: boolean;
	},
): Promise<TurnOutcome> {
	const turn = await findTurn(turnId);
	if (!turn) return { cancelled: true };
	let last: TurnRow | undefined;
	let backInQueue: string[] = [];
	const inFunction = turn.runtime === "function";
	const boxUp = inFunction
		? (await deps.boxes.status(turn.agentId)) !== null
		: turn.boxId !== null;
	const endedBefore =
		turn.status === "ended" && opts.retried ? turn : undefined;
	if (turn.status !== "ended" || endedBefore) {
		const now = nowOf(deps);
		let ended = endedBefore;
		let error = endedBefore?.error ?? null;
		if (!endedBefore) {
			const box =
				turn.boxId && !inFunction
					? await deps.boxes.status(turn.agentId)
					: null;
			if (!turn.settledAt && box && (turn.superseded || opts.timedOut)) {
				await deps.runner
					.cancel(box, { sessionId: turn.groupId })
					.catch((error: unknown) =>
						console.error(`[chats] turn ${turnId} was not cancelled:`, error),
					);
			}
			error = turn.superseded
				? null
				: (turn.error ??
					(opts.error ? shortReason(opts.error) : null) ??
					(opts.timedOut && !turn.settledAt ? "it took too long" : null));
			const end = (tx: Pick<PgDatabase<PgQueryResultHKT>, "update">) =>
				tx
					.update(chatsTurns)
					.set({ status: "ended", endedAt: now, error })
					.where(and(eq(chatsTurns.id, turnId), ne(chatsTurns.status, "ended")))
					.returning();
			[, [ended]] = await Promise.all([
				closeTurnQuestions(turnId),
				turn.threadId === null
					? end(db)
					: dbWs.transaction(async (tx) => {
							await lockDev(tx, turn.agentId);
							const rows = await end(tx);
							if (rows[0]) backInQueue = await endTakenEvents(tx, rows[0], now);
							return rows;
						}),
			]);
		}
		last = ended;
		// Before its event is settled, which marks one the Dev did not report as told when it posted.
		const asks = ended
			? await askedOfPerson(ended, now).catch((failure: unknown) => {
					console.error(
						`[chats] turn ${turnId}: whether it needs a person:`,
						failure,
					);
					return null;
				})
			: null;
		// Read after this turn's end, so of two turns that end together at least one sees the other ended.
		await settleDevStatus(turn, { boxUp, now });
		const onEvent = ended
			? await settleTurnEvent(ended, { error }).catch((failure: unknown) => {
					console.error(
						`[chats] turn ${turnId}: its event was not settled:`,
						failure,
					);
					return false;
				})
			: false;
		const noted =
			error !== null && !turn.parentTurnId && (onEvent || !opts.replied);
		publishIn(turn, {
			type: "turn.ended",
			...turnEvent(turn),
			...(error ? { error } : {}),
			...(noted ? { noted } : {}),
			reason: endReason(ended ?? turn, error),
		});
		publishRunChanged(turn);
		if (ended && turn.threadId !== null) await settleTakenEvents(ended);
		for (const id of backInQueue)
			publishIn(turn, { type: "turn.queued", ...turnEvent({ ...turn, id }) });
		if (ended && inFunction && !opts.logged && !turn.settledAt) {
			await endInSessionLog(deps, ended, now).catch((failure: unknown) =>
				console.error(
					`[chats] turn ${turnId}: its end is not in the session's log:`,
					failure,
				),
			);
		}
		if (ended && turn.taskId) {
			await markTaskTurnEnded(
				{ ...turn, taskId: turn.taskId },
				{ error, superseded: turn.superseded, answer: turn.answer },
			).catch((failure: unknown) =>
				console.error(
					`[chats] turn ${turnId}: its task was not updated:`,
					failure,
				),
			);
		}
		if (ended && error && opts.replied) {
			console.warn(`[chats] turn ${turnId} failed after its reply: ${error}`);
		} else if (ended && error && noted && !onEvent) {
			await postNote(turn, error);
		}
		// An error after the reply is said nowhere, unless it put the task back.
		const quiet = asks === "failed" && !noted && !turn.taskId;
		if (ended)
			await (asks && !quiet
				? tellMainChat(deps, ended, asks)
				: cardInMainChat(ended)
			).catch(notTold(turnId));
	}
	// Read after the turn is ended: a turn queued before then is freed here, one queued after finds the Dev free.
	const [queued, latest] = await Promise.all([
		db
			.select({
				id: chatsTurns.id,
				groupId: chatsTurns.groupId,
				threadId: chatsTurns.threadId,
			})
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, turn.agentId),
					eq(chatsTurns.status, "queued"),
					isNull(chatsTurns.joinedTurnId),
				),
			),
		last ?? findTurn(turnId),
	]);
	// A retry does not know which events its first attempt put back, so it looks after all that wait in the thread.
	const mayHaveNoRun = (next: { id: string } & Place) =>
		backInQueue.includes(next.id) ||
		(opts.retried && turn.threadId !== null && next.threadId === turn.threadId);
	await Promise.all(
		queued.map((next) =>
			mayHaveNoRun(next)
				? pickUpAgain(deps, next.id)
				: deps.turnRuns.free(next.id),
		),
	);
	if (boxUp) await scheduleIdleStop(deps, turn.agentId);
	return outcomeOf(latest);
}

/** The events that ended with their turn: each keeps what the Dev reported, or shows what came of the turn. */
async function settleTakenEvents(turn: TurnRow) {
	const events = await eventsEndedWith(turn.id);
	const { error } = turn;
	await Promise.all(
		events.map(async (event) => {
			await settleTurnEvent(
				{ ...turn, automationRunId: event.automationRunId },
				{ error },
			).catch((failure: unknown) =>
				console.error(
					`[chats] turn ${event.id}: its event was not settled:`,
					failure,
				),
			);
		}),
	);
	if (events[0]) publishRunChanged(events[0]);
}

/** A function turn that no step ended: its live view in the session's log ends too. */
async function endInSessionLog(deps: TurnDeps, turn: TurnRow, now: Date) {
	const fn = deps.functionTurns;
	if (!fn || !turn.startedAt) return;
	const session = await openRow(turn.agentId, turn);
	if (!session) return;
	await fn.sessionLog(session.id).append({
		stepKey: `${turn.id}:end`,
		turnId: turn.id,
		turnEnd: {
			id: turn.id,
			status: turn.superseded ? "interrupted" : "failed",
			startedAtMs: turn.startedAt.getTime(),
			completedAtMs: now.getTime(),
			...(turn.error ? { error: { message: turn.error } } : {}),
		},
	});
}

const RUN_LOST = "its run stopped";

/** A turn whose run failed, so no step of it ends the turn. One that settled before that did its work: it ends with no error. */
export async function endFailedRun(
	deps: TurnDeps,
	turnId: string,
	retried = false,
): Promise<TurnOutcome> {
	const settled = (await findTurn(turnId))?.settledAt;
	return finishTurn(deps, turnId, {
		timedOut: true,
		retried,
		...(settled ? {} : { error: RUN_LOST }),
	});
}

/**
 * Ends turns queued or running for longer than any run keeps one: their run
 * was lost, and nothing else would end them. One Dev's, or every Dev's.
 */
export async function endStaleTurns(
	deps: TurnDeps,
	agentId?: string,
): Promise<number> {
	const before = new Date(nowOf(deps).getTime() - STALE_TURN_MS);
	const stale = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(
			and(
				agentId ? eq(chatsTurns.agentId, agentId) : undefined,
				isNull(chatsTurns.joinedTurnId),
				or(
					and(
						eq(chatsTurns.status, "running"),
						lt(chatsTurns.startedAt, before),
					),
					and(
						eq(chatsTurns.status, "queued"),
						lt(chatsTurns.createdAt, before),
					),
				),
			),
		);
	for (const { id } of stale) {
		console.error(`[chats] turn ${id}: its run was lost, so it is ended`);
		await finishTurn(deps, id, { timedOut: true, error: RUN_LOST }).catch(
			(error: unknown) =>
				console.error(`[chats] turn ${id} was not ended:`, error),
		);
	}
	await restartQueuedTurns(deps, agentId);
	return stale.length;
}

/** A queued turn's run makes its hook and claims within seconds; one still queued after this may have lost its run. */
export const QUEUED_RUN_CHECK_MS = 60_000;

/** Wakes a queued turn, and gives it a new run when none holds it any more. */
async function pickUpAgain(deps: TurnDeps, turnId: string) {
	try {
		if (await deps.turnRuns.wakeQueued?.(turnId)) return;
		console.warn(
			`[chats] turn ${turnId}: no run held it, so it gets a new one`,
		);
		await deps.turnRuns.start(turnId);
	} catch (error) {
		console.error(`[chats] turn ${turnId} was not picked up again:`, error);
	}
}

/** Turns queued for a while: each is woken, and one that no run holds any more gets a new run. */
async function restartQueuedTurns(deps: TurnDeps, agentId?: string) {
	if (!deps.turnRuns.wakeQueued) return;
	const queued = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(
			and(
				agentId ? eq(chatsTurns.agentId, agentId) : undefined,
				eq(chatsTurns.status, "queued"),
				isNull(chatsTurns.joinedTurnId),
				lt(
					chatsTurns.createdAt,
					new Date(nowOf(deps).getTime() - QUEUED_RUN_CHECK_MS),
				),
			),
		);
	for (const { id } of queued) await pickUpAgain(deps, id);
}

/** Whether the Dev posted during the turn where the turn is; a message it sent to a thread from the main conversation is not its reply. */
export async function postedInTurn(
	turn: Pick<TurnRow, "id" | "agentId"> & Place,
): Promise<boolean> {
	const [posted] = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, turn.id),
				eq(chatsMessages.authorAgentId, turn.agentId),
				inPlace(chatsMessages, turn),
				noCardInThread(turn, chatsMessages.clientId),
			),
		)
		.limit(1);
	return posted !== undefined;
}

async function postNote(turn: TurnRow, error: string) {
	if (await failureIsOnTask(turn, error)) return;
	await postDevNote(turn, `couldn't reply: ${error}`, `turn-failed:${turn.id}`);
}

/** A line about a Dev, shown as a note in its chat or thread: no author, centred. The same `clientId` posts once. */
export async function postDevNote(
	turn: { agentId: string } & Place,
	said: string,
	clientId?: string,
) {
	const [agent] = await db
		.select({ name: chatsAgents.name })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, turn.agentId));
	const [note] = await db
		.insert(chatsMessages)
		.values({
			groupId: turn.groupId,
			threadId: turn.threadId,
			text: `${agent?.name ?? "The Dev"} ${said}`,
			clientId,
		})
		.onConflictDoNothing()
		.returning();
	if (!note) return;
	publishIn(turn, {
		type: "message.created",
		message: await messageView(note),
		task: null,
	});
}

/**
 * The idle stop, once the idle timeout has passed since a turn or a job: stops
 * the box if the Dev is still idle and no turn or job of it ran since. Helpers
 * are jobs too. A job's log lives only in the box, so an ended job keeps the
 * box up until its notice turn has run. Under the Dev's row lock, so a turn
 * claimed meanwhile waits for the stop and then wakes a fresh box.
 */
export async function stopIfIdle(
	deps: TurnDeps,
	agentId: string,
): Promise<boolean> {
	await endStaleTurns(deps, agentId);
	const stopped = await dbWs.transaction(async (tx) => {
		const [agent] = await tx
			.select()
			.from(chatsAgents)
			.where(eq(chatsAgents.id, agentId))
			.for("update");
		if (!agent || agent.status !== "idle") return false;
		const idleFor = agent.lastActiveAt
			? nowOf(deps).getTime() - agent.lastActiveAt.getTime()
			: deps.idleTimeoutMs;
		if (idleFor < deps.idleTimeoutMs) return false;
		// A queued turn may be a job's notice, and the Dev reads the job's log in the box then.
		const [due] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, agentId),
					inArray(chatsTurns.status, ["queued", "running"]),
				),
			)
			.limit(1);
		if (due) return false;
		// Each job's end schedules the idle stop again.
		if (await worksInBackground(tx, agentId)) return false;
		// An ended job keeps its row until its notice turn is queued.
		const [unheard] = await tx
			.select({ id: chatsJobs.id })
			.from(chatsJobs)
			.where(eq(chatsJobs.agentId, agentId))
			.limit(1);
		if (unheard) return false;
		// Its notice brings a turn, whose end schedules the idle stop again.
		const box = await deps.boxes.status(agentId, { fresh: true });
		if (box && (await boxBusy(deps, box))) return false;
		await deps.boxes.stop(agentId);
		await tx
			.update(chatsAgents)
			.set({ status: "stopped", boxId: null })
			.where(eq(chatsAgents.id, agentId));
		return true;
	});
	if (!stopped) return false;
	const links = await db
		.select({ groupId: chatsGroupAgents.groupId })
		.from(chatsGroupAgents)
		.where(eq(chatsGroupAgents.agentId, agentId))
		.orderBy(asc(chatsGroupAgents.createdAt));
	for (const link of links) {
		publishChats(chatsGroupChannel(link.groupId), {
			type: "dev.status",
			devId: agentId,
			groupId: link.groupId,
			status: "stopped",
		});
	}
	return true;
}
