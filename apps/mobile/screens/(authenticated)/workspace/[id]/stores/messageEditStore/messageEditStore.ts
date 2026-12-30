import { create } from "zustand";
import {
	savedTab,
	useLastSessionTabStore,
} from "../../../../stores/lastSessionTabStore";

export interface MessageEdit {
	text: string;
	/** Resolves to false when the edit was not sent; the reason is already shown. */
	send: (text: string) => Promise<boolean>;
}

interface MessageEditStore {
	edit: MessageEdit | null;
	open: (edit: MessageEdit) => void;
	close: () => void;
	/** The chat that an edit made, by the edited chat, until the workspace screen opens it. */
	nextChat: Record<string, string>;
	opened: (editedId: string) => void;
}

/** The message the edit sheet is open on. */
export const useMessageEditStore = create<MessageEditStore>()((set) => ({
	edit: null,
	open: (edit) => set({ edit }),
	close: () => set({ edit: null }),
	nextChat: {},
	opened: (editedId) =>
		set(({ nextChat: { [editedId]: _, ...nextChat } }) => ({ nextChat })),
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
