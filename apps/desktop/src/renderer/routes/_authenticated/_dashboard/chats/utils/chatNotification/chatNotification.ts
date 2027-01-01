import {
	type ChatState,
	callsForEach,
	chatTitle,
	cutLine,
	fileTitle,
	findThread,
	mentionPill,
	mentionsUser,
	messageLine,
	NOTIFICATION_BODY_MAX,
	renderMentions,
} from "@superset/chats-core";
import type { ApiMessage, ApiTask, RealtimeEvent } from "@superset/chats-sync";
import { MAIN_CONVERSATION } from "../../constants";

/** Where the person is looking when an event arrives. */
export interface Attention {
	openChatId: string | null;
	focused: boolean;
}

const GROUP_PREFIX = "chat:";

export const chatNotificationGroup = (chatId: string, threadId?: string) =>
	[`${GROUP_PREFIX}${chatId}`, ...(threadId ? [threadId] : [])].join(":");

/** The conversation a notification's reply goes to, or null for another feature's target. */
export function placeOfReplyTarget(
	target: string,
): { chatId: string; threadId: string | null } | null {
	if (!target.startsWith(GROUP_PREFIX)) return null;
	const [chatId, threadId] = target.slice(GROUP_PREFIX.length).split(":");
	return chatId ? { chatId, threadId: threadId ?? null } : null;
}

/**
 * The desktop notification a realtime event gets, or null: only new messages
 * and questions, never the viewer's own, a note with no author, an
 * automation's event (the Dev replies when someone is needed), one in the
 * chat they are looking at, or one in a thread that does not call them.
 */
export function chatNotification(
	state: ChatState,
	event: RealtimeEvent,
	attention: Attention,
) {
	if (event.type === "message.created")
		return messageNotification(state, event.message, event.task, attention);
	if (event.type === "question.asked")
		return messageNotification(state, event.message, null, attention);
	if (event.type === "thread.created")
		return event.message
			? threadNotification(state, event.thread.id, event.message, attention)
			: null;
	if (
		event.type === "thread.event" &&
		(event.event.type === "message.created" ||
			event.event.type === "question.asked")
	)
		return threadNotification(
			state,
			event.threadId,
			event.event.message,
			attention,
			event.event.type === "message.created" ? event.event.task : null,
		);
	return null;
}

function threadNotification(
	state: ChatState,
	threadId: string,
	message: ApiMessage,
	attention: Attention,
	task: ApiTask | null = null,
) {
	const thread = findThread(state, threadId);
	const calls =
		mentionsUser(message.text, state.meId) || (thread && callsForEach(thread));
	return calls
		? messageNotification(state, message, task, attention, threadId)
		: null;
}

function messageNotification(
	state: ChatState,
	message: ApiMessage,
	task: ApiTask | null,
	attention: Attention,
	threadId?: string,
) {
	if (message.authorId === state.meId || message.event) return null;
	if (attention.focused && attention.openChatId === message.groupId)
		return null;
	const chat = state.chats.find((entry) => entry.id === message.groupId);
	if (!chat) return null;
	const author = message.authorDevId
		? state.devs[message.authorDevId]?.name
		: message.authorId
			? state.members[message.authorId]?.name
			: undefined;
	if (!author) return null;
	const line = messageLine({
		text: renderMentions(
			message.text,
			(ref) => mentionPill(state, chat, ref).name,
		),
		taskTitle: task?.title,
		appName: message.appId
			? state.apps.find((app) => app.id === message.appId)?.name
			: null,
		questionTitle: message.question?.title,
		fileName: message.file ? fileTitle(message.file) : null,
		voiceMs: message.voice?.durationMs ?? null,
	});
	const group = chatNotificationGroup(chat.id, threadId);
	return {
		title: author,
		subtitle: chat.kind === "group" ? chatTitle(state, chat) : undefined,
		body: cutLine(line, NOTIFICATION_BODY_MAX),
		clickPath: `/chats/${chat.id}?thread=${threadId ?? MAIN_CONVERSATION}`,
		id: message.id,
		groupId: group,
		replyTarget: group,
	};
}
