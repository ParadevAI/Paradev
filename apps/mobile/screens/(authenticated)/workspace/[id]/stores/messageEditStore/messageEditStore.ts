import { parseAttachmentTags, userMessageText } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { create } from "zustand";
import {
	savedTab,
	useLastSessionTabStore,
} from "../../../../stores/lastSessionTabStore";

export interface MessageEdit {
	message: UserMessage;
	text: string;
}

export interface EditAttempt extends MessageEdit {
	commandId: string;
}

/** Every record is keyed by the edited chat, and outlives that chat's screen. */
interface MessageEditStore {
	edits: Record<string, MessageEdit>;
	sending: Record<string, true>;
	/** An edit that was sent and got no answer: the host may have made its chat. */
	unanswered: Record<string, EditAttempt>;
	/** The chat that an edit made, until the workspace screen opens it. */
	nextChat: Record<string, string>;
	start: (chatId: string, message: UserMessage) => void;
	setText: (chatId: string, text: string) => void;
	cancel: (chatId: string) => void;
	opened: (chatId: string) => void;
}

export function without<T>(
	record: Record<string, T>,
	key: string,
): Record<string, T> {
	const { [key]: _, ...rest } = record;
	return rest;
}

export const useMessageEditStore = create<MessageEditStore>()((set) => ({
	edits: {},
	sending: {},
	unanswered: {},
	nextChat: {},
	start: (chatId, message) =>
		set(({ edits }) => ({
			edits: {
				...edits,
				[chatId]: {
					message,
					text: parseAttachmentTags(userMessageText(message)).text,
				},
			},
		})),
	setText: (chatId, text) =>
		set((state) => {
			const edit = state.edits[chatId];
			return edit
				? { edits: { ...state.edits, [chatId]: { ...edit, text } } }
				: state;
		}),
	cancel: (chatId) =>
		set((state) =>
			state.sending[chatId] ? state : { edits: without(state.edits, chatId) },
		),
	opened: (chatId) =>
		set(({ nextChat }) => ({ nextChat: without(nextChat, chatId) })),
}));

/**
 * Moves the workspace to the chat an edit made, unless the user went to another
 * chat. A workspace left on the edited chat would start its closed agent again.
 */
export function followEditedChat({
	workspaceId,
	editedId,
	nextId,
}: {
	workspaceId: string;
	editedId: string;
	nextId: string;
}) {
	const tabs = useLastSessionTabStore.getState();
	if (savedTab(tabs, workspaceId)?.terminalId !== editedId) return;
	tabs.setLastSessionTab(workspaceId, nextId, "chat");
	useMessageEditStore.setState(({ nextChat }) => ({
		nextChat: { ...nextChat, [editedId]: nextId },
	}));
}
