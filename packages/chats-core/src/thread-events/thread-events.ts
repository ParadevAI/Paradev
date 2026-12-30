import { type ChatState, messagesOf } from "../chat-state/chat-state.ts";
import { lastMatch } from "../last-match/last-match.ts";
import type { Message } from "../model/model.ts";
import type { Thread } from "../threads/threads.ts";

const byTime = (a: Message, b: Message) => a.at.localeCompare(b.at);

/** The state with events that came in threads, each once: a later copy replaces the one held. */
export function withThreadEvents(
	state: ChatState,
	events: Message[],
): ChatState {
	if (events.length === 0) return state;
	const ids = new Set(events.map(({ id }) => id));
	return {
		...state,
		threadEvents: [
			...(state.threadEvents ?? []).filter(({ id }) => !ids.has(id)),
			...events,
		].sort(byTime),
	};
}

export function withoutThreadEvents(
	state: ChatState,
	gone: (event: Message) => boolean,
): ChatState {
	if (!state.threadEvents?.some(gone)) return state;
	return {
		...state,
		threadEvents: state.threadEvents.filter((event) => !gone(event)),
	};
}

/** A chat's messages with the events that went to its threads, which it shows only as a line; oldest first. */
export function messagesAndThreadEvents(
	state: ChatState,
	chatId: string,
): Message[] {
	const messages = messagesOf(state, chatId);
	const known = new Set(messages.map(({ id }) => id));
	const events = (state.threadEvents ?? []).filter(
		({ id, chatId: eventChatId }) => eventChatId === chatId && !known.has(id),
	);
	return events.length > 0 ? [...messages, ...events].sort(byTime) : messages;
}

/** The last event that came in a trigger's thread, as far as this client can tell. */
export const lastThreadEvent = (
	state: ChatState,
	thread: Thread,
): Message | undefined =>
	lastMatch(
		state.threadEvents ?? [],
		({ threadId }) => threadId === thread.id,
	) ??
	(thread.automationRunId
		? state.messages.find(
				({ automationRunId }) => automationRunId === thread.automationRunId,
			)
		: undefined);
