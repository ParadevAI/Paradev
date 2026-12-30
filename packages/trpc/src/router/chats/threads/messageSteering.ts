import { db, dbWs } from "@superset/db/client";
import { chatsMessages, chatsThreads, chatsTurns } from "@superset/db/schema";
import type { Steering } from "@superset/dev-runtime/runTurnStep";
import { inputsOf, type TranscriptRow } from "@superset/dev-runtime/sessionLog";
import { and, asc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { TurnDeps } from "../turns/engine";
import { messageIdField } from "../turns/turn-header";
import { entryIdsIn } from "./attention/attentionPrompt";
import { lockDev } from "./eventQueue";
import { inPlace, type Place, publishIn } from "./place";

type TurnRow = typeof chatsTurns.$inferSelect;
type TaskTurn = Pick<TurnRow, "id" | "agentId" | "taskId"> & Place;

const leadOf = (work: string, end: string) =>
	`People wrote in this thread while you work${work}. Answer each message that needs you once, here, with \`send_update\`, and do what it asks. Then go on with your work. ${end}`;

const TASK_LEAD = leadOf(
	" on its task",
	"Your final message is still the task's whole result, also if you wrote it already.",
);

const REPLY_LEAD = leadOf(
	"",
	"People see only `send_update` and `reply`, not your final text: at the end, `reply` with what they still need to know, if anything.",
);

/** After a question or a background job the Dev goes on with the task in such a turn. */
const GOES_ON: TurnRow["startedBy"][] = ["answer", "notice"];

/** Whether people's messages reach the turn while it runs: the task's own, or one that goes on with it, in the task's thread. */
export async function takesMessages(
	turn: Pick<TurnRow, "startedBy" | "threadId" | "taskId" | "parentTurnId">,
): Promise<boolean> {
	if (turn.threadId === null || turn.parentTurnId !== null) return false;
	if (turn.taskId !== null) return true;
	if (!GOES_ON.includes(turn.startedBy)) return false;
	const [thread] = await db
		.select({ taskId: chatsThreads.taskId })
		.from(chatsThreads)
		.where(eq(chatsThreads.id, turn.threadId));
	return Boolean(thread?.taskId);
}

/**
 * The turn and those whose work it goes on with: the one that waits for its answer, the one that made its task, those
 * it tells the main chat about, and, after a question or a background job, the Dev's earlier ones in the thread.
 */
const workOf = (turnId: string) => sql`array(
	with recursive work as (
		select ${turnId}::uuid as id
		union
		select earlier.id
		from work
		inner join ${chatsTurns} turn on turn.id = work.id
		cross join lateral (
			select turn.parent_turn_id as id
			union all
			select card.turn_id from ${chatsMessages} card where card.task_id = turn.task_id
			union all
			select previous.id from ${chatsTurns} previous
			where turn.started_by in ${GOES_ON}
				and previous.thread_id = turn.thread_id
				and previous.agent_id = turn.agent_id
				and previous.created_at < turn.created_at
			union all
			(${entryIdsIn(sql`turn.prompt`)} and turn.started_by = 'notice' and turn.thread_id is null)
		) earlier
		where earlier.id is not null
	)
	select id from work
)`;

/** Who wrote the messages that were taken in the turn's work, and those that a newer one replaced and brought with it. */
export async function writersOfTaken(
	turnId: string,
): Promise<(string | null)[]> {
	const taken = await db
		.select({ authorId: chatsMessages.authorId, userId: chatsTurns.userId })
		.from(chatsTurns)
		.leftJoin(chatsMessages, eq(chatsMessages.id, chatsTurns.messageId))
		.where(
			and(
				sql`${chatsTurns.joinedTurnId} = any(${workOf(turnId)})`,
				eq(chatsTurns.startedBy, "message"),
			),
		);
	return taken.map(({ authorId, userId }) => authorId ?? userId);
}

/** A person's message to the Dev in the thread, with `joined`: null for one that waits, or the turn that took it. */
const unreadMessages = (turn: TaskTurn, joined: string | null): SQL =>
	and(
		eq(chatsTurns.agentId, turn.agentId),
		inPlace(chatsTurns, turn),
		eq(chatsTurns.startedBy, "message"),
		eq(chatsTurns.status, "queued"),
		eq(chatsTurns.superseded, false),
		joined === null
			? isNull(chatsTurns.joinedTurnId)
			: eq(chatsTurns.joinedTurnId, joined),
	) as SQL;

/** A message that is deleted later still counts as its writer's. */
const keepsWriter = sql`coalesce(${chatsTurns.userId}, (
	select ${chatsMessages.authorId} from ${chatsMessages} where ${chatsMessages.id} = ${chatsTurns.messageId}
))`;

/** Under the Dev's row lock, as claims are, so a message is claimed by its own run or taken, never both. */
const takeMessages = (turn: TaskTurn) =>
	dbWs.transaction(async (tx) => {
		await lockDev(tx, turn.agentId);
		const [taker] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.id, turn.id),
					eq(chatsTurns.status, "running"),
					eq(chatsTurns.superseded, false),
					isNull(chatsTurns.settledAt),
				),
			);
		if (!taker) return [];
		return tx
			.update(chatsTurns)
			.set({ joinedTurnId: turn.id, userId: keepsWriter })
			.where(unreadMessages(turn, null))
			.returning({ id: chatsTurns.id });
	});

interface JoinedMessage {
	text: string;
	/** The person's words as `text` has them. */
	body: string;
	replaced: string[];
}

/** Whether a turn's input has the message as it reads now: an edit keeps the id. */
function hasMessage(input: string, messageId: string, body: string) {
	const at = input.indexOf(messageIdField(messageId).join(": "));
	if (at < 0) return false;
	const from = input.slice(at);
	const words = `\n\n${body}`;
	return from.endsWith(words) || from.includes(`${words}\n\n`);
}

/**
 * What people write to the Dev in its task's thread, as what reaches the
 * turn that works on the task there. A message waits as a queued turn, which
 * that turn takes: `joinedTurnId` names it from then on. It is `queued`
 * until the session's log has its text and `running` after, and ends with the
 * turn that took it, or goes back to the queue when it was not read.
 */
export function messageSteering(
	deps: Pick<TurnDeps, "turnRuns" | "now">,
	turn: TaskTurn,
	/** The session's log as the step found it. */
	rows: TranscriptRow[],
	readMessage: (
		message: Pick<TurnRow, "messageId" | "userId">,
	) => Promise<JoinedMessage | null>,
): Steering {
	/** The messages this step got, each with the turns of those it replaced. */
	const given = new Map<string, string[]>();
	const logged = inputsOf(rows, turn.id);
	const read = async (ids: string[]) => {
		if (ids.length === 0) return;
		const startedAt = deps.now?.() ?? new Date();
		const replaced = ids.flatMap((id) => given.get(id) ?? []);
		await Promise.all([
			db
				.update(chatsTurns)
				.set({ status: "running", startedAt })
				.where(and(inArray(chatsTurns.id, ids), unreadMessages(turn, turn.id))),
			replaced.length > 0
				? db
						.update(chatsTurns)
						.set({ startedAt })
						.where(inArray(chatsTurns.id, replaced))
				: null,
		]);
	};
	const waits = async () => {
		const [waiting] = await db
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(unreadMessages(turn, null))
			.limit(1);
		return waiting !== undefined;
	};
	return {
		async unread() {
			const taken = (await waits())
				? (await takeMessages(turn)).map(({ id }) => id)
				: [];
			// Their own runs find them taken, and stop.
			await Promise.all(taken.map((id) => deps.turnRuns.free(id)));
			const unread = await db
				.select({
					id: chatsTurns.id,
					messageId: chatsTurns.messageId,
					userId: chatsTurns.userId,
				})
				.from(chatsTurns)
				.where(unreadMessages(turn, turn.id))
				.orderBy(asc(chatsTurns.createdAt), asc(chatsTurns.id));
			const messages = (
				await Promise.all(
					unread
						.filter(({ id }) => !given.has(id))
						.map(async (row) => {
							const message = await readMessage(row);
							return message ? [{ ...row, ...message }] : [];
						}),
				)
			).flat();
			for (const { id, replaced } of messages) given.set(id, replaced);
			const replaced = messages.flatMap((message) => message.replaced);
			if (replaced.length > 0)
				await db
					.update(chatsTurns)
					.set({ joinedTurnId: turn.id, userId: keepsWriter })
					.where(inArray(chatsTurns.id, replaced));
			// A step that crashed after the log had them did not mark them read.
			const known = messages.filter(
				({ id, messageId, body }) =>
					!taken.includes(id) &&
					messageId !== null &&
					logged.some((input) => hasMessage(input, messageId, body)),
			);
			await read(known.map(({ id }) => id));
			const fresh = messages.filter((message) => !known.includes(message));
			// For the apps they no longer wait: the turn that took them shows the work.
			for (const turnId of [...replaced, ...fresh.map(({ id }) => id)])
				publishIn(turn, {
					type: "turn.ended",
					devId: turn.agentId,
					groupId: turn.groupId,
					turnId,
				});
			const lead = turn.taskId ? TASK_LEAD : REPLY_LEAD;
			return fresh.map(({ id, text }, index) => ({
				id,
				text: index === 0 ? `${lead}\n\n${text}` : text,
			}));
		},
		read,
	};
}
