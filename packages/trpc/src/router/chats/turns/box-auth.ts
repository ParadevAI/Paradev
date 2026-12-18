import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsGroupAgents,
	chatsJobs,
	chatsTurns,
} from "@superset/db/schema";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import {
	type BoxKeys,
	verifyBoxCredential,
	verifyTurnToken,
} from "./box-tokens";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Added to every request a box makes to the API by the box's network proxy. */
export const BOX_CREDENTIAL_HEADER = "x-dev-box";
/** Sent instead of the box credential by a turn's step running in the API. */
export const TURN_TOKEN_HEADER = "x-dev-turn";
/** The chat a box's request is for, set by the runner. Not a secret: the credential says who is asking. */
export const CHAT_HEADER = "x-dev-chat";
/** The running turn a box command acts in, when its Dev runs several sessions in the chat at once. */
export const TURN_ID_HEADER = "x-dev-turn-id";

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
export interface BoxClaims {
	agentId: string;
	groupId: string;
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
 * also after a turn there in the last two hours, acting as that turn.
 */
export async function boxTurn(
	keys: BoxKeys,
	headers: Headers,
	opts: { background?: boolean; now?: Date } = {},
): Promise<BoxClaims> {
	const { agentId, groupId } = await boxAgent(keys, headers);
	const named = headers.get(TURN_ID_HEADER);
	const [turn] = await db
		.select({ id: chatsTurns.id, userId: chatsTurns.userId })
		.from(chatsTurns)
		.where(
			and(
				eq(chatsTurns.agentId, agentId),
				eq(chatsTurns.groupId, groupId),
				eq(chatsTurns.status, "running"),
			),
		)
		.orderBy(
			...(named && UUID.test(named)
				? [desc(sql`${chatsTurns.id} = ${named}`)]
				: []),
			desc(chatsTurns.startedAt),
		)
		.limit(1);
	if (!turn && opts.background) {
		const since = new Date((opts.now ?? new Date()).getTime() - BACKGROUND_MS);
		const [last] = await db
			.select({ id: chatsTurns.id, userId: chatsTurns.userId })
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.agentId, agentId),
					eq(chatsTurns.groupId, groupId),
					gt(chatsTurns.startedAt, since),
				),
			)
			.orderBy(desc(chatsTurns.startedAt))
			.limit(1);
		if (last) {
			return {
				agentId,
				groupId,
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
	return { agentId, groupId, userId: turn.userId, turnId: turn.id };
}

export interface TurnRow {
	id: string;
	agentId: string;
	groupId: string;
	userId: string | null;
	status: (typeof chatsTurns.$inferSelect)["status"];
}

async function findTurn(turnId: string): Promise<TurnRow | undefined> {
	const [turn] = await db
		.select({
			id: chatsTurns.id,
			agentId: chatsTurns.agentId,
			groupId: chatsTurns.groupId,
			userId: chatsTurns.userId,
			status: chatsTurns.status,
		})
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn;
}

async function helperWorks(agentId: string, helperId: string) {
	const [job] = await db
		.select({ id: chatsJobs.id })
		.from(chatsJobs)
		.where(
			and(
				eq(chatsJobs.agentId, agentId),
				eq(chatsJobs.id, helperId),
				eq(chatsJobs.kind, "helper"),
				eq(chatsJobs.status, "running"),
			),
		);
	return job !== undefined;
}

/**
 * The turn a request with a turn token acts in: the token's turn, while it
 * runs, in the token's chat only. A helper's token acts in the turn that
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
		userId: turn.userId,
		turnId: turn.id,
	};
}
