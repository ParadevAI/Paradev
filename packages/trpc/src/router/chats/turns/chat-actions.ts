import { db } from "@superset/db/client";
import { chatsMessages } from "@superset/db/schema";
import type {
	ChatActions,
	QuestionStatus,
} from "@superset/dev-runtime/chatTools";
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
