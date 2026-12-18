import { db } from "@superset/db/client";
import {
	chatsAgents,
	chatsMessages,
	chatsQuestions,
} from "@superset/db/schema";
import type {
	QuestionCard,
	QuestionStatus,
} from "@superset/dev-runtime/chatTools";
import type { StepChatActions } from "@superset/dev-runtime/runTurnStep";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { and, eq, gt } from "drizzle-orm";
import { connectUrl } from "../../plugins/proxy/resolve-target";
import { devText } from "./box-api";
import type { BoxClaims } from "./box-auth";
import { postDevMessage, postDevNote } from "./engine";
import {
	askQuestion,
	askSchema,
	cancelQuestion,
	MAX_WAIT_S,
	releaseQuestion,
	waitForAnswer,
} from "./questions";

const TASK_TURN =
	"This is a task turn: your final message is your note on the task. To tell the chat something, use send_update.";
const REPLACED = "This turn was replaced by a newer message";

export const CONNECTED = "Connected";

const STEP_QUESTION = { turnWaiting: false };

/** The request's link when it is the one the API builds for its connector; an app's own result may carry any link. */
export function ownConnectLink(
	request: PluginConnectRequest,
	organizationId: string,
): string | null {
	return request.connector &&
		request.connectUrl === connectUrl(request.connector, organizationId)
		? request.connectUrl
		: null;
}

/** The card that asks a Dev's owner to connect an app; picking `CONNECTED` starts the next turn. */
export function connectCard(
	request: PluginConnectRequest,
	ownerUserId: string,
	link: string | null,
): QuestionCard {
	const app = request.connectorLabel;
	return {
		kind: "select",
		title: `Connect ${app} so I can go on`,
		body: link
			? `Open ${link} to connect ${app}, then pick ${CONNECTED}.`
			: `Connect ${app} in Plugins, then pick ${CONNECTED}.`,
		options: [{ label: CONNECTED }],
		answerer: ownerUserId,
	};
}

/**
 * Posts the connect card for the Dev's owner and lets go of it, so the turn can end and the answer start the next.
 * A card for the same app still open is enough: its answer starts the next turn.
 */
async function showConnectCard(
	claims: BoxClaims,
	request: PluginConnectRequest,
) {
	const [agent] = await db
		.select({
			ownerUserId: chatsAgents.ownerUserId,
			organizationId: chatsAgents.organizationId,
		})
		.from(chatsAgents)
		.where(eq(chatsAgents.id, claims.agentId));
	if (!agent?.ownerUserId)
		throw new Error("This Dev has no owner to connect apps");
	const card = connectCard(
		request,
		agent.ownerUserId,
		ownConnectLink(request, agent.organizationId),
	);
	const [open] = await db
		.select({ id: chatsQuestions.id })
		.from(chatsQuestions)
		.where(
			and(
				eq(chatsQuestions.groupId, claims.groupId),
				eq(chatsQuestions.agentId, claims.agentId),
				eq(chatsQuestions.forUserId, agent.ownerUserId),
				eq(chatsQuestions.title, card.title),
				eq(chatsQuestions.status, "open"),
				gt(chatsQuestions.expiresAt, new Date()),
			),
		)
		.limit(1);
	if (open) return;
	const question = await askQuestion(
		claims,
		askSchema.parse(card),
		STEP_QUESTION,
	);
	await releaseQuestion(claims, question.id);
}

function aborted(signal: AbortSignal) {
	return new Promise<never>((_resolve, reject) => {
		if (signal.aborted) reject(signal.reason);
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		});
	});
}

/** The chat tools of a turn's step in the API: the engine's functions the box's `/cli/*` routes call, called directly. */
export function stepChatActions(claims: BoxClaims): StepChatActions {
	const post = async (
		input: string,
		endsTurn: boolean,
		replyTo: string | undefined,
		toolCallId: string | undefined,
	) => {
		const { text } = devText.parse({ text: input });
		const posted = await postDevMessage(claims, {
			text,
			endsTurn,
			...(replyTo ? { replyTo } : {}),
			...(toolCallId ? { toolCallId } : {}),
		});
		if (posted === "task") throw new Error(TASK_TURN);
		if (!posted) throw new Error(REPLACED);
	};
	return {
		reply: (text, replyTo, toolCallId) => post(text, true, replyTo, toolCallId),
		sendUpdate: (text, replyTo, toolCallId) =>
			post(text, false, replyTo, toolCallId),
		questions: {
			ask: async (card) =>
				askQuestion(claims, askSchema.parse(card), STEP_QUESTION),
			wait: async (id, signal) =>
				(await Promise.race([
					waitForAnswer(claims, id, MAX_WAIT_S),
					aborted(signal),
				])) as QuestionStatus,
			release: async (id) =>
				(await releaseQuestion(claims, id)) as QuestionStatus,
			cancel: (id) => cancelQuestion(claims, id),
			notify: (text) => postDevNote(claims, `says: ${text}`),
		},
		connect: (request) => showConnectCard(claims, request),
		async findByToolCall(toolCallId) {
			const [message] = await db
				.select({ id: chatsMessages.id })
				.from(chatsMessages)
				.where(
					and(
						eq(chatsMessages.authorAgentId, claims.agentId),
						eq(chatsMessages.toolCallId, toolCallId),
					),
				)
				.limit(1);
			return message ? { messageId: message.id } : null;
		},
	};
}
