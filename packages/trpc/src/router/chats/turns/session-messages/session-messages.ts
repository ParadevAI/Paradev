import { db, dbWs } from "@superset/db/client";
import {
	chatsHelperMessages,
	chatsSessions,
	chatsTriggers,
	chatsTurns,
} from "@superset/db/schema";
import { noticeText } from "@superset/dev-runtime/background";
import type { Steering } from "@superset/dev-runtime/runTurnStep";
import type {
	BackgroundSession,
	SubagentActions,
} from "@superset/dev-runtime/subagents";
import {
	and,
	asc,
	desc,
	eq,
	gt,
	gte,
	inArray,
	isNotNull,
	isNull,
	lte,
	ne,
	or,
} from "drizzle-orm";
import {
	enqueueNoticeTurn,
	runtimeForTurn,
	startRun,
	TURN_WAIT_MS,
	type TurnDeps,
	TurnNotStarted,
} from "../engine";
import { STALE_TURN_MS } from "../flow";
import type { HelperParent } from "../helpers";
import { openSession } from "../sessions";
import { formatTime, turnHeader } from "../turn-header";

type TurnRow = typeof chatsTurns.$inferSelect;
type Tx = Parameters<Parameters<typeof dbWs.transaction>[0]>[0];

/** The Dev's turn that reaches a background session: it must run in the chat's own session. */
export type SessionParent = Pick<
	HelperParent,
	"agentId" | "groupId" | "sessionId" | "userId"
>;

const MESSAGE_TITLE = "Message from your chat session";
const MESSAGE_GUIDE =
	"You, in this chat's own session (the conversation with people in the chat), sent this background session a message with `send_message`. Nobody in the chat sees this turn, and you have no `reply` tool here. Do what the message asks, then end with your answer as your final message: it goes back to the chat session as a notice.";
const MESSAGE_LEAD =
	"(A message from your chat session, sent with `send_message`. Answer it in your final message: that goes back to the chat session.)";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const nowOf = (deps: Pick<TurnDeps, "now">) => deps.now?.() ?? new Date();

const noAgent = (ref: string) => `No agent ${ref} in this chat.`;

/** A message turn: it took a message from the chat's session as its input. */
export const isSessionMessageTurn = (turn: Pick<TurnRow, "prompt">) =>
	turn.prompt?.startsWith(`## ${MESSAGE_TITLE}\n`) ?? false;

const framed = (message: string) => `${MESSAGE_LEAD}\n\n${message}`;

function messagePrompt(texts: string[], now: Date): string {
	const header = turnHeader(MESSAGE_TITLE, [["Time", formatTime(now)]]);
	return `${header}\n\n${MESSAGE_GUIDE}\n\n${texts.join("\n\n")}`;
}

async function isChatSession(parent: SessionParent): Promise<boolean> {
	if (!UUID.test(parent.sessionId)) return false;
	const [row] = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.id, parent.sessionId),
				eq(chatsSessions.agentId, parent.agentId),
				eq(chatsSessions.groupId, parent.groupId),
				isNull(chatsSessions.triggerId),
				isNull(chatsSessions.parentSessionId),
			),
		);
	return Boolean(row);
}

/** A turn of the trigger's session that runs now, or waits to and has not lost its run. */
const openTurnIn = (triggerId: string, now: Date) =>
	and(
		eq(chatsTurns.triggerId, triggerId),
		or(
			and(
				eq(chatsTurns.status, "running"),
				gt(chatsTurns.startedAt, new Date(now.getTime() - STALE_TURN_MS)),
			),
			and(
				eq(chatsTurns.status, "queued"),
				gt(chatsTurns.createdAt, new Date(now.getTime() - TURN_WAIT_MS)),
			),
		),
	);

/** The Dev's background sessions in the chat, one per trigger, for the chat's own session only. */
export async function backgroundSessions(
	parent: SessionParent,
	now: Date = new Date(),
): Promise<BackgroundSession[]> {
	if (!(await isChatSession(parent))) return [];
	const triggers = await db
		.select()
		.from(chatsTriggers)
		.where(
			and(
				eq(chatsTriggers.agentId, parent.agentId),
				eq(chatsTriggers.groupId, parent.groupId),
			),
		)
		.orderBy(asc(chatsTriggers.createdAt));
	return Promise.all(
		triggers.map(async (trigger) => {
			const [session, activity] = await Promise.all([
				openSession(parent.agentId, parent.groupId, trigger.id),
				triggerActivity(trigger.id, now),
			]);
			return {
				id: session.id,
				name: trigger.title,
				paused: trigger.paused,
				...activity,
			};
		}),
	);
}

/** Whether a turn runs in the trigger's session now, and what its last ended turn said, or why it failed. */
export async function triggerActivity(
	triggerId: string,
	now: Date,
): Promise<Pick<BackgroundSession, "running" | "lastEndedAt" | "lastText">> {
	const [[running], [last]] = await Promise.all([
		db
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.triggerId, triggerId),
					eq(chatsTurns.status, "running"),
					gt(chatsTurns.startedAt, new Date(now.getTime() - STALE_TURN_MS)),
				),
			)
			.limit(1),
		db
			.select({
				endedAt: chatsTurns.endedAt,
				answer: chatsTurns.answer,
				error: chatsTurns.error,
			})
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.triggerId, triggerId),
					eq(chatsTurns.status, "ended"),
					isNotNull(chatsTurns.endedAt),
					or(isNotNull(chatsTurns.answer), isNotNull(chatsTurns.error)),
				),
			)
			.orderBy(desc(chatsTurns.endedAt))
			.limit(1),
	]);
	const lastText = last?.error ? `Failed: ${last.error}` : last?.answer?.trim();
	return {
		running: Boolean(running),
		...(last?.endedAt ? { lastEndedAt: last.endedAt.toISOString() } : {}),
		...(lastText ? { lastText } : {}),
	};
}

const lockTrigger = (tx: Tx, triggerId: string) =>
	tx
		.select()
		.from(chatsTriggers)
		.where(eq(chatsTriggers.id, triggerId))
		.for("update");

async function startMessageTurn(deps: TurnDeps, turnId: string) {
	await startRun(deps, turnId).catch((error: unknown) => {
		if (!(error instanceof TurnNotStarted)) throw error;
	});
}

/**
 * `send_message` from the chat's own session to one of its background
 * sessions. Under the trigger's row lock: a paused trigger refuses it; a turn
 * running or queued there reads it before its next step; else it starts a
 * turn there with the message as its input. Either way the turn that takes
 * it ends with a notice to the chat.
 */
export async function messageBackgroundSession(
	deps: TurnDeps,
	parent: SessionParent,
	input: { id: string; message: string },
): Promise<"queued" | "started"> {
	const ref = input.id.trim();
	if (!UUID.test(ref) || !(await isChatSession(parent)))
		throw new Error(noAgent(input.id));
	const [target] = await db
		.select({ triggerId: chatsSessions.triggerId })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.id, ref),
				eq(chatsSessions.agentId, parent.agentId),
				eq(chatsSessions.groupId, parent.groupId),
				isNotNull(chatsSessions.triggerId),
			),
		);
	const triggerId = target?.triggerId;
	if (!triggerId) throw new Error(noAgent(input.id));
	if ((await runtimeForTurn(deps, parent.agentId)) !== "function")
		throw new Error("Background sessions don't run for this Dev.");
	const session = await openSession(parent.agentId, parent.groupId, triggerId);
	const now = nowOf(deps);
	const text = framed(input.message);
	const taken = await dbWs.transaction(async (tx) => {
		const [trigger] = await lockTrigger(tx, triggerId);
		if (!trigger) return { refused: noAgent(input.id) };
		if (trigger.paused)
			return {
				refused: `Background session ${trigger.title} (${session.id}) is paused: it takes no message. People in the chat can turn its trigger back on.`,
			};
		const [open] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(openTurnIn(triggerId, now))
			.limit(1);
		if (open) {
			await tx
				.insert(chatsHelperMessages)
				.values({ sessionId: session.id, text, createdAt: now });
			return { how: "queued" as const };
		}
		const [turn] = await tx
			.insert(chatsTurns)
			.values({
				agentId: parent.agentId,
				groupId: parent.groupId,
				triggerId,
				userId: parent.userId,
				runtime: "function",
				prompt: messagePrompt([text], now),
				createdAt: now,
			})
			.returning({ id: chatsTurns.id });
		if (!turn) throw new Error("The message's turn was not stored");
		return { how: "started" as const, turnId: turn.id };
	});
	if ("refused" in taken) throw new Error(taken.refused);
	if (taken.how === "started") await startMessageTurn(deps, taken.turnId);
	return taken.how;
}

const ofTrigger = (triggerId: string) =>
	and(
		eq(chatsSessions.id, chatsHelperMessages.sessionId),
		eq(chatsSessions.triggerId, triggerId),
	);

/** Messages from the chat's session to any generation of the trigger's session that no turn read yet, oldest first. */
export async function unreadSessionMessages(
	triggerId: string,
	tx: Pick<Tx, "select"> = db,
): Promise<{ id: string; text: string }[]> {
	return tx
		.select({ id: chatsHelperMessages.id, text: chatsHelperMessages.text })
		.from(chatsHelperMessages)
		.innerJoin(chatsSessions, ofTrigger(triggerId))
		.where(isNull(chatsHelperMessages.readAt))
		.orderBy(asc(chatsHelperMessages.createdAt));
}

/** A trigger turn reads the chat session's messages before each model call, as a working helper does. */
export function sessionSteering(triggerId: string, now: () => Date): Steering {
	return {
		unread: () => unreadSessionMessages(triggerId),
		async read(ids) {
			if (ids.length === 0) return;
			await db
				.update(chatsHelperMessages)
				.set({ readAt: now() })
				.where(
					and(
						inArray(chatsHelperMessages.id, ids),
						isNull(chatsHelperMessages.readAt),
					),
				);
		},
	};
}

async function readDuring(turn: TurnRow, until: Date): Promise<boolean> {
	if (!turn.triggerId || !turn.startedAt) return false;
	const [read] = await db
		.select({ id: chatsHelperMessages.id })
		.from(chatsHelperMessages)
		.innerJoin(chatsSessions, ofTrigger(turn.triggerId))
		.where(
			and(
				gte(chatsHelperMessages.readAt, turn.startedAt),
				lte(chatsHelperMessages.readAt, until),
			),
		)
		.limit(1);
	return Boolean(read);
}

/** The chat's notice for a turn that took its message: the turn's final text, or why it failed. */
async function answerChatSession(deps: TurnDeps, turn: TurnRow) {
	if (!turn.triggerId) return;
	const took =
		isSessionMessageTurn(turn) ||
		(await readDuring(turn, turn.endedAt ?? nowOf(deps)));
	if (!took) return;
	const [[trigger], session] = await Promise.all([
		db
			.select({ title: chatsTriggers.title })
			.from(chatsTriggers)
			.where(eq(chatsTriggers.id, turn.triggerId)),
		openSession(turn.agentId, turn.groupId, turn.triggerId),
	]);
	const what = `Background session "${trigger?.title ?? "background"}"`;
	const answer = turn.answer?.trim();
	await enqueueNoticeTurn(
		deps,
		{ agentId: turn.agentId, groupId: turn.groupId, userId: turn.userId },
		noticeText(
			{ id: session.id, kind: "session" },
			turn.error
				? {
						status: "failed",
						summary: `${what} failed on your message: ${turn.error}`,
						...(answer ? { result: answer } : {}),
					}
				: {
						status: "completed",
						summary: `${what} answered your message`,
						result: answer || "(no final text)",
					},
		),
		undefined,
		null,
	);
}

/** Messages that came after the ended turn's last step: the next turn in the session takes them, or a turn of their own. */
async function takeLeftovers(deps: TurnDeps, turn: TurnRow) {
	const triggerId = turn.triggerId;
	if (!triggerId) return;
	const now = nowOf(deps);
	const turnId = await dbWs.transaction(async (tx) => {
		const [trigger] = await lockTrigger(tx, triggerId);
		if (!trigger) return null;
		const [open] = await tx
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(and(openTurnIn(triggerId, now), ne(chatsTurns.id, turn.id)))
			.limit(1);
		if (open) return null;
		const unread = await unreadSessionMessages(triggerId, tx);
		if (unread.length === 0) return null;
		await tx
			.update(chatsHelperMessages)
			.set({ readAt: now })
			.where(
				inArray(
					chatsHelperMessages.id,
					unread.map((message) => message.id),
				),
			);
		const [next] = await tx
			.insert(chatsTurns)
			.values({
				agentId: turn.agentId,
				groupId: turn.groupId,
				triggerId,
				userId: turn.userId,
				runtime: "function",
				prompt: messagePrompt(
					unread.map((message) => message.text),
					now,
				),
				createdAt: now,
			})
			.returning({ id: chatsTurns.id });
		return next?.id ?? null;
	});
	if (turnId) await startMessageTurn(deps, turnId);
}

/** The messages the ended turn read: its session log holds them, and the chat has heard back. Later reads stay. */
async function forgetReadMessages(turn: TurnRow) {
	if (!turn.triggerId || !turn.endedAt) return;
	await db
		.delete(chatsHelperMessages)
		.where(
			and(
				inArray(
					chatsHelperMessages.sessionId,
					db
						.select({ id: chatsSessions.id })
						.from(chatsSessions)
						.where(eq(chatsSessions.triggerId, turn.triggerId)),
				),
				lte(chatsHelperMessages.readAt, turn.endedAt),
			),
		);
}

/** A trigger turn ended: the chat hears what came of its message, and a message it never read gets a turn. */
export async function endSessionMessages(deps: TurnDeps, turn: TurnRow) {
	await answerChatSession(deps, turn);
	await takeLeftovers(deps, turn);
	await forgetReadMessages(turn);
}

/** The background-session tools of a turn in the chat's own session. */
export function sessionActions(
	deps: TurnDeps,
	parent: SessionParent,
): Pick<SubagentActions, "sessions" | "messageSession"> {
	return {
		sessions: () => backgroundSessions(parent, nowOf(deps)),
		messageSession: (input) => messageBackgroundSession(deps, parent, input),
	};
}
