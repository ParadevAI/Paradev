import { db } from "@superset/db/client";
import {
	automationEvents,
	automationRuns,
	automations,
	chatsMessages,
	chatsTaskNotes,
	chatsTurns,
	tasks,
	userIdentities,
	users,
} from "@superset/db/schema";
import {
	TASK_UPDATES,
	TASK_UPDATES_TITLE,
	type TriggerOutcome,
} from "@superset/dev-runtime/triggers";
import {
	and,
	asc,
	between,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	ne,
	type SQL,
	sql,
} from "drizzle-orm";
import { alias, unionAll } from "drizzle-orm/pg-core";
import { env } from "../../../../env";
import { eventTitle } from "../../../automation/devTarget/utils/eventTitle";
import { eventContext } from "../../../automation/triggerContext";
import { cutNote, failureNote } from "../../eventMessages";
import { messageIdRange } from "../../turns/message-id-range";
import { toUser } from "../../views";
import { devRunStatus } from "../utils/devRunStatus";

/** What a history covers: these triggers, and with `taskUpdates` the comments that woke these Devs, in these chats only. */
export interface EventScope {
	triggerIds: string[];
	devIds: string[];
	chatIds: string[];
	taskUpdates: boolean;
}

export interface TriggerEventRow {
	id: string;
	at: Date;
	/** `tasks` for the built-in Task updates. */
	triggerId: string;
	trigger: string;
	devId: string;
	title: string;
	from: string | null;
	/** The sender as the app names it, when nobody here is known by it. */
	fromId: string | null;
	outcome: TriggerOutcome;
	note: string | null;
	link: string | null;
	messageId: string | null;
	/** The thread it went to; null in the main chat. */
	threadId: string | null;
	taskId: string | null;
}

export interface TriggerEventDetailRow extends TriggerEventRow {
	run: { status: string; startedAt: Date | null; endedAt: Date | null };
	content: string | null;
}

const CONTENT_MAX = 12_000;

/** A run whose turn or event message is in another chat stays there: a trigger can move, its history does not. */
const ranInScope = (chatIds: string[]) => {
	const elsewhere = (table: typeof chatsTurns | typeof chatsMessages) =>
		sql`not exists (select 1 from ${table} where ${table.automationRunId} = ${automationRuns.id} and ${table.groupId} not in ${chatIds})`;
	return and(elsewhere(chatsTurns), elsewhere(chatsMessages));
};

const runsOf = (scope: EventScope, when: SQL | undefined) =>
	and(
		inArray(automationRuns.automationId, scope.triggerIds),
		when,
		ranInScope(scope.chatIds),
	);

const commentsFor = (scope: EventScope, when: SQL | undefined) =>
	and(
		scope.taskUpdates ? undefined : sql`false`,
		inArray(chatsTurns.agentId, scope.devIds),
		inArray(chatsTurns.groupId, scope.chatIds),
		eq(chatsTurns.startedBy, "task_comment"),
		when,
	);

const isEmpty = (scope: EventScope) =>
	scope.chatIds.length === 0 || scope.devIds.length === 0;

async function keysOf(
	scope: EventScope,
	when: { run: SQL | undefined; turn: SQL | undefined },
	page: { limit: number; offset: number },
) {
	const upToPage = page.offset + page.limit;
	return unionAll(
		db
			.select({
				id: automationRuns.id,
				at: automationRuns.createdAt,
				isComment: sql<boolean>`false`.as("is_comment"),
			})
			.from(automationRuns)
			.where(runsOf(scope, when.run))
			.orderBy(desc(automationRuns.createdAt), desc(automationRuns.id))
			.limit(upToPage),
		db
			.select({
				id: chatsTurns.id,
				at: chatsTurns.createdAt,
				isComment: sql<boolean>`true`.as("is_comment"),
			})
			.from(chatsTurns)
			.where(commentsFor(scope, when.turn))
			.orderBy(desc(chatsTurns.createdAt), desc(chatsTurns.id))
			.limit(upToPage),
	)
		.orderBy(sql`created_at desc`, sql`id desc`)
		.limit(page.limit)
		.offset(page.offset);
}

/** Events of the scope since a time, newest first. */
export async function triggerEvents(
	scope: EventScope,
	page: { since: Date; limit: number; offset: number },
): Promise<{ events: TriggerEventRow[]; nextOffset: number | null }> {
	if (isEmpty(scope)) return { events: [], nextOffset: null };
	const keys = await keysOf(
		scope,
		{
			run: gte(automationRuns.createdAt, page.since),
			turn: gte(chatsTurns.createdAt, page.since),
		},
		{ limit: page.limit + 1, offset: page.offset },
	);
	return {
		events: (await rowsOf(keys.slice(0, page.limit))).map(
			({ run: _run, content: _content, ...event }) => event,
		),
		nextOffset: keys.length > page.limit ? page.offset + page.limit : null,
	};
}

/** The events whose id starts with `prefix`, in full: two at most, so a caller can tell one from several. */
export async function triggerEventsById(
	scope: EventScope,
	prefix: string,
): Promise<TriggerEventDetailRow[]> {
	const range = messageIdRange(prefix);
	if (!range || isEmpty(scope)) return [];
	return rowsOf(
		await keysOf(
			scope,
			{
				run: between(automationRuns.id, ...range),
				turn: between(chatsTurns.id, ...range),
			},
			{ limit: 2, offset: 0 },
		),
		{ withContent: true },
	);
}

/** How many events each trigger had since a time, and how many task comments each Dev. */
export async function countEvents(
	scope: EventScope,
	since: Date,
): Promise<{
	byTrigger: Map<string, number>;
	commentsByDev: Map<string, number>;
}> {
	if (isEmpty(scope)) return { byTrigger: new Map(), commentsByDev: new Map() };
	const [runs, comments] = await Promise.all([
		db
			.select({ id: automationRuns.automationId, total: count() })
			.from(automationRuns)
			.where(runsOf(scope, gte(automationRuns.createdAt, since)))
			.groupBy(automationRuns.automationId),
		db
			.select({ id: chatsTurns.agentId, total: count() })
			.from(chatsTurns)
			.where(commentsFor(scope, gte(chatsTurns.createdAt, since)))
			.groupBy(chatsTurns.agentId),
	]);
	const totals = (rows: { id: string; total: number }[]) =>
		new Map(rows.map(({ id, total }) => [id, total]));
	return { byTrigger: totals(runs), commentsByDev: totals(comments) };
}

async function rowsOf(
	keys: { id: string; isComment: boolean }[],
	opts: { withContent?: boolean } = {},
): Promise<TriggerEventDetailRow[]> {
	const idsOf = (isComment: boolean) =>
		keys.filter((key) => key.isComment === isComment).map((key) => key.id);
	const [runs, comments] = await Promise.all([
		runRows(idsOf(false), opts.withContent ?? false),
		commentRows(idsOf(true)),
	]);
	const byId = new Map([...runs, ...comments].map((row) => [row.id, row]));
	return keys.flatMap(({ id }) => byId.get(id) ?? []);
}

const turnColumns = {
	status: chatsTurns.status,
	error: chatsTurns.error,
	superseded: chatsTurns.superseded,
	startedAt: chatsTurns.startedAt,
	endedAt: chatsTurns.endedAt,
	threadId: chatsTurns.threadId,
};

async function runRows(
	ids: string[],
	withContent: boolean,
): Promise<TriggerEventDetailRow[]> {
	if (ids.length === 0) return [];
	const rows = await db
		.select({
			id: automationRuns.id,
			at: automationRuns.createdAt,
			scheduledFor: automationRuns.scheduledFor,
			status: automationRuns.status,
			error: automationRuns.error,
			organizationId: automationRuns.organizationId,
			triggerId: automations.id,
			trigger: automations.name,
			devId: automations.devAgentId,
			turn: turnColumns,
			message: {
				id: chatsMessages.id,
				threadId: chatsMessages.threadId,
				event: chatsMessages.event,
				status: chatsMessages.eventStatus,
				note: chatsMessages.eventNote,
			},
			event: {
				provider: automationEvents.provider,
				eventType: automationEvents.eventType,
				title: automationEvents.title,
				url: automationEvents.url,
				actorLogin: automationEvents.actorLogin,
				ref: automationEvents.ref,
				repositoryId: automationEvents.repositoryId,
				payload: withContent
					? automationEvents.payload
					: sql<unknown>`null`.as("no_payload"),
			},
		})
		.from(automationRuns)
		.innerJoin(automations, eq(automations.id, automationRuns.automationId))
		.leftJoin(chatsTurns, eq(chatsTurns.automationRunId, automationRuns.id))
		.leftJoin(
			chatsMessages,
			eq(chatsMessages.automationRunId, automationRuns.id),
		)
		.leftJoin(automationEvents, eq(automationEvents.id, automationRuns.eventId))
		.where(inArray(automationRuns.id, ids));
	const names = await slackNames(
		rows.flatMap(({ organizationId, event }) =>
			event?.provider === "slack" && event.actorLogin
				? [{ organizationId, id: event.actorLogin }]
				: [],
		),
	);
	return rows.flatMap(({ message, turn, ...row }) => {
		if (!row.devId) return [];
		const run = devRunStatus(row, turn);
		// With no turn and no message nothing says which chat it was for, so what came in is not told.
		const event = message || turn ? row.event : null;
		const isSlack = event?.provider === "slack";
		const sender = event?.actorLogin ?? null;
		return [
			{
				id: row.id,
				at: row.at,
				triggerId: row.triggerId,
				trigger: row.trigger,
				devId: row.devId,
				title: message?.event?.title ?? eventTitle(event, row.trigger),
				from: isSlack && sender ? (names.get(sender) ?? null) : sender,
				fromId: sender,
				...outcomeOf(message, run),
				link: message?.event?.url ?? event?.url ?? null,
				messageId: message?.id ?? null,
				threadId: message?.threadId ?? turn?.threadId ?? null,
				taskId: null,
				run: {
					status: run.status,
					startedAt: turn?.startedAt ?? null,
					endedAt: turn?.endedAt ?? null,
				},
				content: withContent ? contentOf(event, row.scheduledFor) : null,
			},
		];
	});
}

function outcomeOf(
	message: { status: TriggerOutcome | null; note: string | null } | null,
	run: ReturnType<typeof devRunStatus>,
): { outcome: TriggerOutcome; note: string | null } {
	if (message?.status) return { outcome: message.status, note: message.note };
	if (run.status === "failed")
		return { outcome: "failed", note: failureNote(run.error, false) };
	return {
		outcome: run.status === "succeeded" ? "skipped" : "working",
		note: null,
	};
}

function contentOf(
	event: Parameters<typeof eventContext>[0] | null,
	scheduledFor: Date | null,
): string | null {
	if (!event)
		return scheduledFor
			? `Its time on the schedule: ${scheduledFor.toISOString()}`
			: null;
	const { context, truncated } = eventContext(event, CONTENT_MAX);
	return `${JSON.stringify(context, null, 2)}${truncated ? "\n(cut to fit)" : ""}`;
}

/** Slack says who sent a message by id; the people here who linked their Slack account have a name. */
async function slackNames(
	senders: { organizationId: string; id: string }[],
): Promise<Map<string, string>> {
	const [first] = senders;
	if (!first) return new Map();
	const rows = await db
		.select({
			id: userIdentities.externalId,
			displayName: userIdentities.displayName,
			user: { id: users.id, name: users.name, email: users.email },
		})
		.from(userIdentities)
		.innerJoin(users, eq(users.id, userIdentities.userId))
		.where(
			and(
				eq(userIdentities.organizationId, first.organizationId),
				eq(userIdentities.provider, "slack"),
				inArray(userIdentities.externalId, [
					...new Set(senders.map((sender) => sender.id)),
				]),
			),
		);
	return new Map(
		rows.map((row) => [
			row.id,
			row.displayName ?? toUser(row.user).displayName,
		]),
	);
}

/** A comment's outcome is read from its turn: what the Dev posted, else its own note on the task, else nothing. */
async function commentRows(ids: string[]): Promise<TriggerEventDetailRow[]> {
	if (ids.length === 0) return [];
	const [rows, posts, notes] = await Promise.all([
		db
			.select({
				id: chatsTurns.id,
				at: chatsTurns.createdAt,
				devId: chatsTurns.agentId,
				answer: chatsTurns.answer,
				turn: turnColumns,
				text: chatsTaskNotes.text,
				task: { id: tasks.id, title: tasks.title, slug: tasks.slug },
				by: { id: users.id, name: users.name, email: users.email },
			})
			.from(chatsTurns)
			.leftJoin(chatsTaskNotes, eq(chatsTaskNotes.id, chatsTurns.taskNoteId))
			.leftJoin(tasks, eq(tasks.id, chatsTaskNotes.taskId))
			.leftJoin(users, eq(users.id, chatsTurns.userId))
			.where(inArray(chatsTurns.id, ids)),
		db
			.selectDistinctOn([chatsMessages.turnId], {
				turnId: chatsMessages.turnId,
				text: chatsMessages.text,
			})
			.from(chatsMessages)
			.where(
				and(
					inArray(chatsMessages.turnId, ids),
					isNotNull(chatsMessages.authorAgentId),
				),
			)
			.orderBy(chatsMessages.turnId, asc(chatsMessages.createdAt)),
		notesInTurns(ids),
	]);
	const posted = new Map(posts.map((post) => [post.turnId, post.text]));
	return rows.map(({ turn, ...row }) => {
		const run = devRunStatus({ status: "dispatched", error: null }, turn);
		const told = posted.get(row.id);
		const did = notes.get(row.id);
		const ended: { outcome: TriggerOutcome; note: string | null } =
			told !== undefined
				? { outcome: "told", note: cutNote(told) }
				: did !== undefined
					? { outcome: "did", note: cutNote(did) }
					: { outcome: "skipped", note: row.answer && cutNote(row.answer) };
		return {
			id: row.id,
			at: row.at,
			triggerId: TASK_UPDATES,
			trigger: TASK_UPDATES_TITLE,
			devId: row.devId,
			title: row.task?.title ?? TASK_UPDATES_TITLE,
			from: row.by ? toUser(row.by).displayName : null,
			fromId: null,
			...(run.status === "succeeded" ? ended : outcomeOf(null, run)),
			link: row.task
				? `${env.NEXT_PUBLIC_WEB_URL}/tasks/${row.task.slug}`
				: null,
			messageId: null,
			threadId: turn.threadId,
			taskId: row.task?.id ?? null,
			run: {
				status: run.status,
				startedAt: turn.startedAt,
				endedAt: turn.endedAt,
			},
			content: row.text,
		};
	});
}

/** The first note each Dev left on the commented task while its turn ran. */
async function notesInTurns(ids: string[]): Promise<Map<string, string>> {
	const devNote = alias(chatsTaskNotes, "dev_note");
	const rows = await db
		.selectDistinctOn([chatsTurns.id], {
			turnId: chatsTurns.id,
			text: devNote.text,
		})
		.from(chatsTurns)
		.innerJoin(chatsTaskNotes, eq(chatsTaskNotes.id, chatsTurns.taskNoteId))
		.innerJoin(
			devNote,
			and(
				eq(devNote.taskId, chatsTaskNotes.taskId),
				eq(devNote.agentId, chatsTurns.agentId),
				ne(devNote.text, ""),
				between(devNote.createdAt, chatsTurns.startedAt, chatsTurns.endedAt),
			),
		)
		.where(inArray(chatsTurns.id, ids))
		.orderBy(chatsTurns.id, asc(devNote.createdAt));
	return new Map(rows.map((row) => [row.turnId, row.text]));
}
