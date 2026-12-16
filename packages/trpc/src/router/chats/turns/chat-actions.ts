import { db } from "@superset/db/client";
import { chatsAgents, chatsMessages } from "@superset/db/schema";
import type {
	ChatActions,
	QuestionCard,
	QuestionStatus,
} from "@superset/dev-runtime/chatTools";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { and, eq } from "drizzle-orm";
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

/** The card that asks a Dev's owner to connect an app; picking `CONNECTED` starts the next turn. */
function connectCard(
	request: PluginConnectRequest,
	ownerUserId: string,
): QuestionCard {
	const app = request.connectorLabel;
	return {
		kind: "select",
		title: `Connect ${app} so I can go on`,
		body: request.connectUrl
			? `Open ${request.connectUrl} to connect ${app}, then pick ${CONNECTED}.`
			: `Connect ${app} in Plugins, then pick ${CONNECTED}.`,
		options: [{ label: CONNECTED }],
		answerer: ownerUserId,
	};
}

/** Posts the connect card for the Dev's owner and lets go of it, so the turn can end and the answer start the next. */
async function showConnectCard(
	claims: BoxClaims,
	request: PluginConnectRequest,
) {
	const [agent] = await db
		.select({ ownerUserId: chatsAgents.ownerUserId })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, claims.agentId));
	if (!agent?.ownerUserId)
		throw new Error("This Dev has no owner to connect apps");
	const question = await askQuestion(
		claims,
		askSchema.parse(connectCard(request, agent.ownerUserId)),
	);
	await releaseQuestion(claims, question.id);
}

function notInStep(what: string) {
	return async (): Promise<never> => {
		throw new Error(`${what} isn't available in this turn`);
	};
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
export function stepChatActions(claims: BoxClaims): ChatActions {
	const post = async (
		input: string,
		endsTurn: boolean,
		toolCallId: string | undefined,
	) => {
		const { text } = devText.parse({ text: input });
		const posted = await postDevMessage(claims, {
			text,
			endsTurn,
			...(toolCallId ? { toolCallId } : {}),
		});
		if (posted === "task") throw new Error(TASK_TURN);
		if (!posted) throw new Error(REPLACED);
	};
	return {
		reply: (text, _replyTo, toolCallId) => post(text, true, toolCallId),
		sendUpdate: (text, _replyTo, toolCallId) => post(text, false, toolCallId),
		questions: {
			ask: async (card) => askQuestion(claims, askSchema.parse(card)),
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
		sketch: notInStep("Sketches"),
		reportEvents: notInStep("Reporting events"),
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
