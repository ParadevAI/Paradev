import type { StepChatActions } from "../../../runTurnStep/index.ts";

/** What a Dev did in the chat: posts, question cards and connect cards. */
export interface ChatRecord {
	replies: string[];
	updates: string[];
	questions: string[];
	connectCards: string[];
}

export const emptyChatRecord = (): ChatRecord => ({
	replies: [],
	updates: [],
	questions: [],
	connectCards: [],
});

/**
 * The chat in memory. A question card stays open: the person answers in a later turn, so `release` lets it go at
 * once and the turn ends as asked.
 */
export function createEvalChat() {
	let record = emptyChatRecord();
	const posted = new Map<string, string>();
	let questionCount = 0;
	const post =
		(into: string[]) =>
		async (text: string, _replyTo?: string, toolCallId?: string) => {
			into.push(text);
			if (toolCallId) posted.set(toolCallId, `m-${posted.size + 1}`);
		};
	const actions: StepChatActions = {
		reply: (text, replyTo, toolCallId) =>
			post(record.replies)(text, replyTo, toolCallId),
		sendUpdate: (text, replyTo, toolCallId) =>
			post(record.updates)(text, replyTo, toolCallId),
		findByToolCall: async (toolCallId) => {
			const messageId = posted.get(toolCallId);
			return messageId ? { messageId } : null;
		},
		connect: async (request) => {
			record.connectCards.push(request.connectorLabel);
			return "posted";
		},
		questions: {
			ask: async (card) => {
				record.questions.push(card.title);
				questionCount++;
				return { id: `q-${questionCount}` };
			},
			wait: async () => ({ status: "open" }),
			release: async () => ({ status: "open" }),
			cancel: async () => {},
			notify: async () => {},
		},
	};
	return {
		actions,
		/** What happened since the last take. */
		take(): ChatRecord {
			const taken = record;
			record = emptyChatRecord();
			return taken;
		},
	};
}
