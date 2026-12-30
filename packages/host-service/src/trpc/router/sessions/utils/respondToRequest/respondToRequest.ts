import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import type { ChatRuntime } from "@superset/chat-runtime";
import {
	chatDecisionText,
	chatRequest,
} from "@superset/shared/chat-session-text";
import { approvalById, pendingApprovals } from "../pendingRequests";
import {
	isRefusal,
	type RequestAnswer,
	requestDecision,
} from "../requestDecision";
import { RequestError } from "../requestError";
import { sessionsClientId } from "../sessionsClientId";

const SETTLE_TICKS = 50;

/** The journal shows an answer late, so without this two callers could both win. */
const answering = new WeakMap<ChatRuntime, Set<string>>();

export function isBeingAnswered(
	chat: ChatRuntime,
	sessionId: string,
	requestId: string,
): boolean {
	return !!answering.get(chat)?.has(`${sessionId}:${requestId}`);
}

export function decisionText(
	item: ApprovalRequest,
	decision: Decision | undefined,
): string {
	return chatDecisionText(decision, chatRequest(item));
}

function closedError(item: ApprovalRequest): RequestError {
	return item.status === "answered"
		? new RequestError(
				"request_answered",
				`Request ${item.id} was already answered: ${decisionText(item, item.decision)}.`,
				item.id,
			)
		: new RequestError(
				"request_stale",
				`Request ${item.id} is stale: the agent stopped waiting for it before anyone answered.`,
				item.id,
			);
}

function openApproval(
	chat: ChatRuntime,
	sessionId: string,
	requestId: string | undefined,
): ApprovalRequest {
	if (requestId === undefined) {
		const pending = pendingApprovals(chat, sessionId);
		const [only] = pending;
		if (!only)
			throw new RequestError(
				"no_pending_request",
				`Chat session ${sessionId} has no pending request.`,
			);
		if (pending.length > 1)
			throw new RequestError(
				"request_ambiguous",
				`Chat session ${sessionId} has ${pending.length} pending requests. Name one: ${pending.map(({ id }) => id).join(", ")}.`,
			);
		return only;
	}
	const item = approvalById(chat, sessionId, requestId);
	if (!item)
		throw new RequestError(
			"request_unknown",
			`Chat session ${sessionId} has no request ${requestId}.`,
			requestId,
		);
	if (item.status !== "pending") throw closedError(item);
	return item;
}

export async function answerApproval(
	chat: ChatRuntime,
	sessionId: string,
	item: ApprovalRequest,
	decision: Decision,
): Promise<void> {
	const claims = answering.get(chat) ?? new Set<string>();
	answering.set(chat, claims);
	const claim = `${sessionId}:${item.id}`;
	if (claims.has(claim))
		throw new RequestError(
			"request_answered",
			`Request ${item.id} was already answered.`,
			item.id,
		);
	claims.add(claim);
	try {
		chat.commands.respondToApproval({
			commandId: randomUUID(),
			sessionId,
			approvalId: item.id,
			decision,
		});
		let current: ApprovalRequest | null = item;
		for (
			let tick = 0;
			tick < SETTLE_TICKS && current?.status === "pending";
			tick++
		) {
			await setImmediate();
			current = approvalById(chat, sessionId, item.id);
		}
		if (
			current?.status === "answered" &&
			isDeepStrictEqual(current.decision, decision)
		)
			return;
		if (current && current.status !== "pending") throw closedError(current);
		throw new RequestError(
			"answer_not_taken",
			`The agent did not take the answer to request ${item.id}, which is still pending.`,
			item.id,
		);
	} finally {
		claims.delete(claim);
	}
}

export async function respondToRequest(
	chat: ChatRuntime,
	input: {
		sessionId: string;
		requestId?: string;
		answer: RequestAnswer;
		message?: string;
	},
) {
	const { sessionId } = input;
	const item = openApproval(chat, sessionId, input.requestId);
	const decision = requestDecision(item, input.answer);
	const message = input.message?.trim();
	if (message && !isRefusal(item, decision))
		throw new RequestError(
			"answer_invalid",
			"A message goes only with an answer that declines or cancels. Send other text as a prompt.",
			item.id,
		);
	await answerApproval(chat, sessionId, item, decision);
	return {
		requestId: item.id,
		decision,
		answer: decisionText(item, decision),
		...(message ? { message: tellAgent(chat, sessionId, message) } : {}),
	};
}

/** A prompt, because ACP agents drop a reason that goes with a refusal. */
function tellAgent(chat: ChatRuntime, sessionId: string, text: string) {
	const commandId = randomUUID();
	const turn = chat.live.get(sessionId)?.turn;
	return chat.commands.prompt({
		commandId,
		sessionId,
		clientId: sessionsClientId(commandId),
		content: [{ type: "text", text }],
		...(turn?.status === "running"
			? { softSteer: { expectedTurnId: turn.id } }
			: {}),
	});
}
