import { db, dbWs } from "@superset/db/client";
import { chatsTurns } from "@superset/db/schema";
import type { Steering } from "@superset/dev-runtime/runTurnStep";
import { inputsOf, type TranscriptRow } from "@superset/dev-runtime/sessionLog";
import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { TurnDeps } from "../turns/engine";
import { messageIdField } from "../turns/turn-header";
import { lockDev } from "./eventQueue";
import { inPlace, type Place, publishIn } from "./place";

type TurnRow = typeof chatsTurns.$inferSelect;
type TaskTurn = Pick<TurnRow, "id" | "agentId"> & Place;

const LEAD =
	"People wrote in this thread while you work on its task. Answer each message once, here, with `send_update`, and do what it asks of the task. Then go on with the task: your final message is still its whole result, also if you wrote it already.";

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
			.set({ joinedTurnId: turn.id })
			.where(unreadMessages(turn, null))
			.returning({ id: chatsTurns.id });
	});

/**
 * What people write to the Dev in its task's thread, as what reaches the
 * task's turn while it runs there. A message waits as a queued turn, which
 * the task's turn takes: `joinedTurnId` names it from then on. It is `queued`
 * until the session's log has its text and `running` after, and ends with the
 * task's turn, or goes back to the queue when it was not read.
 */
export function messageSteering(
	deps: Pick<TurnDeps, "turnRuns" | "now">,
	turn: TaskTurn,
	/** The session's log as the step found it. */
	rows: TranscriptRow[],
	textOf: (
		message: Pick<TurnRow, "messageId" | "userId">,
	) => Promise<string | null>,
): Steering {
	const given = new Set<string>();
	let logged = inputsOf(rows, turn.id);
	const read = async (ids: string[]) => {
		if (ids.length === 0) return;
		await db
			.update(chatsTurns)
			.set({ status: "running", startedAt: deps.now?.() ?? new Date() })
			.where(and(inArray(chatsTurns.id, ids), unreadMessages(turn, turn.id)));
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
			if (await waits()) {
				const taken = await takeMessages(turn);
				// Their own runs find them taken, and stop.
				await Promise.all(taken.map(({ id }) => deps.turnRuns.free(id)));
			}
			const unread = await db
				.select({
					id: chatsTurns.id,
					messageId: chatsTurns.messageId,
					userId: chatsTurns.userId,
				})
				.from(chatsTurns)
				.where(unreadMessages(turn, turn.id))
				.orderBy(asc(chatsTurns.createdAt), asc(chatsTurns.id));
			const isLogged = ({ messageId }: { messageId: string | null }) =>
				messageId !== null &&
				logged.some((text) =>
					text.includes(messageIdField(messageId).join(": ")),
				);
			// A step that crashed after the log had them did not mark them read.
			await read(unread.filter(isLogged).map(({ id }) => id));
			const fresh = unread.filter(
				(row) => !isLogged(row) && !given.has(row.id),
			);
			logged = [];
			const texts = await Promise.all(
				fresh.map(async ({ id, messageId, userId }) => {
					given.add(id);
					// For the apps it no longer waits: the task's turn shows the work.
					publishIn(turn, {
						type: "turn.ended",
						devId: turn.agentId,
						groupId: turn.groupId,
						turnId: id,
					});
					return { id, text: await textOf({ messageId, userId }) };
				}),
			);
			return texts
				.flatMap(({ id, text }) => (text ? [{ id, text }] : []))
				.map(({ id, text }, index) => ({
					id,
					text: index === 0 ? `${LEAD}\n\n${text}` : text,
				}));
		},
		read,
	};
}
