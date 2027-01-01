import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupAgents,
	chatsHelpers,
	chatsSessions,
	chatsTurns,
} from "@superset/db/schema";
import { and, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { inPlace, mainOf, type Place } from "../threads/place";
import {
	type BoxKeys,
	verifyBoxCredential,
	verifyTurnToken,
} from "./box-tokens";

/**
 * Added to every request a box makes to the API by the box's network proxy.
 * For a function turn it reaches only the job-event route.
 */
export const BOX_CREDENTIAL_HEADER = "x-dev-box";
/** A function turn's token: sent by its step in the API, and from its box by the `dev` CLI (DEV_TURN_TOKEN). */
export const TURN_TOKEN_HEADER = "x-dev-turn";
/** The chat a box's request is for, set by the runner. Not a secret: the credential says who is asking. */
export const CHAT_HEADER = "x-dev-chat";

export class BoxRequestError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}

/** Which Dev is acting, and in which chat and turn, for a box's request. */
export interface BoxClaims extends Place {
	agentId: string;
	userId: string | null;
	turnId: string;
	/**
	 * No turn runs in the chat: the request is from work the Dev left running
	 * there, acting as its latest turn. Only reads, the model and notices take it.
	 */
	background?: boolean;
}

/** Work a Dev left running outlives its turn by at most this. */
export const BACKGROUND_MS = 2 * 60 * 60_000;

const chatId = z.string().uuid();

/**
 * The Dev whose box sent the request. The credential must be for the Dev's
 * current box, so a stopped box's stops working.
 */
export async function boxDev(
	keys: BoxKeys,
	headers: Headers,
): Promise<{ agentId: string }> {
	const credential = headers.get(BOX_CREDENTIAL_HEADER);
	const box = credential ? await verifyBoxCredential(keys, credential) : null;
	if (!box) {
		throw new BoxRequestError(
			401,
			"unauthorized",
			"Only a Dev's box can call this",
		);
	}
	const [agent] = await db
		.select({ boxId: chatsAgents.boxId })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, box.agentId));
	if (agent?.boxId !== box.boxId) {
		throw new BoxRequestError(401, "unauthorized", "This box was stopped");
	}
	return { agentId: box.agentId };
}

/** `boxDev`, and the chat the request names, which the Dev must be in. */
export async function boxAgent(
	keys: BoxKeys,
	headers: Headers,
): Promise<{ agentId: string; groupId: string }> {
	const { agentId } = await boxDev(keys, headers);
	const chat = chatId.safeParse(headers.get(CHAT_HEADER));
	if (!chat.success) {
		throw new BoxRequestError(
			400,
			"invalid",
			`Say which chat with the ${CHAT_HEADER} header`,
		);
	}
	const [link] = await db
		.select({ agentId: chatsGroupAgents.agentId })
		.from(chatsGroupAgents)
		.where(
			and(
				eq(chatsGroupAgents.groupId, chat.data),
				eq(chatsGroupAgents.agentId, agentId),
			),
		);
	if (!link) {
		throw new BoxRequestError(
			403,
			"forbidden",
			(await wasInChat(agentId, chat.data))
				? "This Dev is no longer in that chat"
				: "This Dev is not in that chat",
		);
	}
	return { agentId, groupId: chat.data };
}

/** A Dev that left a chat keeps its turns there. */
async function wasInChat(agentId: string, groupId: string) {
	const [turn] = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(
			and(eq(chatsTurns.agentId, agentId), eq(chatsTurns.groupId, groupId)),
		)
		.limit(1);
	return turn !== undefined;
}

/**
 * `boxAgent`, during the Dev's running turn in that chat. With `background`,
 * also after a turn there in the last two hours, acting as that turn. Only a
 * turn that runs in the box: a function turn's box acts with the turn token,
 * as every turn in a thread does.
 */
export async function boxTurn(
	keys: BoxKeys,
	headers: Headers,
	opts: { background?: boolean; now?: Date } = {},
): Promise<BoxClaims> {
	const { agentId, groupId } = await boxAgent(keys, headers);
	const [turn] = await db
		.select(turnAuth)
		.from(chatsTurns)
		.where(
			and(
				eq(chatsTurns.agentId, agentId),
				inPlace(chatsTurns, mainOf({ groupId })),
				eq(chatsTurns.status, "running"),
			),
		)
		.orderBy(desc(chatsTurns.startedAt))
		.limit(1);
	if (!turn && opts.background) {
		const since = new Date((opts.now ?? new Date()).getTime() - BACKGROUND_MS);
		const [last] = await db
			.select(turnAuth)
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, agentId),
					inPlace(chatsTurns, mainOf({ groupId })),
					gt(chatsTurns.startedAt, since),
				),
			)
			.orderBy(desc(chatsTurns.startedAt))
			.limit(1);
		if (last) {
			inBox(last);
			return {
				agentId,
				groupId,
				threadId: null,
				userId: last.userId,
				turnId: last.id,
				background: true,
			};
		}
	}
	if (!turn) {
		throw new BoxRequestError(
			403,
			"no_turn",
			"This Dev has no turn running in that chat",
		);
	}
	inBox(turn);
	return {
		agentId,
		groupId,
		threadId: null,
		userId: turn.userId,
		turnId: turn.id,
	};
}

const turnAuth = {
	id: chatsTurns.id,
	userId: chatsTurns.userId,
	runtime: chatsTurns.runtime,
};

function inBox(turn: Pick<typeof chatsTurns.$inferSelect, "runtime">) {
	if (turn.runtime !== "box") {
		throw new BoxRequestError(
			401,
			"turn_token",
			`This turn runs outside the Dev's box: send its turn token (DEV_TURN_TOKEN) in the ${TURN_TOKEN_HEADER} header`,
		);
	}
}

/** The turn a chat, model or app route acts in: the turn token's, else the box's turn that runs in the box. */
export function requestTurn(
	keys: BoxKeys,
	headers: Headers,
	opts: { background?: boolean } = {},
): Promise<BoxClaims> {
	return headers.has(TURN_TOKEN_HEADER)
		? tokenTurn(keys, headers)
		: boxTurn(keys, headers, opts);
}

/** A helper's token posts and changes nothing: what should happen goes in its result to the Dev. */
export async function refuseHelperChange(
	keys: BoxKeys,
	headers: Headers,
): Promise<void> {
	const token = headers.get(TURN_TOKEN_HEADER);
	const claims = token ? await verifyTurnToken(keys, token) : null;
	if (claims?.helperId)
		throw new BoxRequestError(
			403,
			"helper",
			"A helper can only read the chat. Replying, asking, notices, threads, triggers, tasks and files are for the Dev you work for: put what should happen in your result.",
		);
}

export interface TurnRow extends Place {
	id: string;
	agentId: string;
	userId: string | null;
	status: (typeof chatsTurns.$inferSelect)["status"];
}

/** The turn, while its Dev is in its chat. */
async function findTurn(turnId: string): Promise<TurnRow | undefined> {
	const [turn] = await db
		.select({
			id: chatsTurns.id,
			agentId: chatsTurns.agentId,
			groupId: chatsTurns.groupId,
			threadId: chatsTurns.threadId,
			userId: chatsTurns.userId,
			status: chatsTurns.status,
		})
		.from(chatsTurns)
		.innerJoin(
			chatsGroupAgents,
			and(
				eq(chatsGroupAgents.groupId, chatsTurns.groupId),
				eq(chatsGroupAgents.agentId, chatsTurns.agentId),
			),
		)
		.where(eq(chatsTurns.id, turnId));
	return turn;
}

async function helperWorks(agentId: string, helperId: string) {
	const [helper] = await db
		.select({ id: chatsHelpers.sessionId })
		.from(chatsHelpers)
		.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
		.where(
			and(
				eq(chatsSessions.agentId, agentId),
				eq(chatsHelpers.sessionId, helperId),
				eq(chatsHelpers.status, "running"),
			),
		);
	return helper !== undefined;
}

/**
 * The turn a request with a turn token acts in: the token's turn, while it
 * runs and its Dev is in the chat, in the token's chat only. A helper's token acts in the turn that
 * started the helper, while the helper works.
 */
export async function tokenTurn(
	keys: BoxKeys,
	headers: Headers,
	opts: {
		now?: Date;
		findTurn?: (turnId: string) => Promise<TurnRow | undefined>;
		helperWorks?: (agentId: string, helperId: string) => Promise<boolean>;
	} = {},
): Promise<BoxClaims> {
	const token = headers.get(TURN_TOKEN_HEADER);
	const claims = token ? await verifyTurnToken(keys, token, opts.now) : null;
	if (!claims) {
		throw new BoxRequestError(
			401,
			"unauthorized",
			"This turn token is not valid",
		);
	}
	const chat = headers.get(CHAT_HEADER);
	if (chat !== null && chat !== claims.groupId) {
		throw new BoxRequestError(
			403,
			"forbidden",
			"This turn token is for another chat",
		);
	}
	const turn = await (opts.findTurn ?? findTurn)(claims.turnId);
	if (
		!turn ||
		turn.agentId !== claims.agentId ||
		turn.groupId !== claims.groupId
	) {
		throw new BoxRequestError(403, "forbidden", "No such turn in this chat");
	}
	if (claims.helperId) {
		const works = opts.helperWorks ?? helperWorks;
		if (!(await works(claims.agentId, claims.helperId))) {
			throw new BoxRequestError(403, "no_turn", "This helper has ended");
		}
	} else if (turn.status !== "running") {
		throw new BoxRequestError(403, "no_turn", "This turn has ended");
	}
	return {
		agentId: turn.agentId,
		groupId: turn.groupId,
		threadId: turn.threadId,
		userId: turn.userId,
		turnId: turn.id,
	};
}
