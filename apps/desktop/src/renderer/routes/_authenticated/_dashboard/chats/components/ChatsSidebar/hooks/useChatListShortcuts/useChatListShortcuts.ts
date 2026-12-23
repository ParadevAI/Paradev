import { useHotkey } from "renderer/hotkeys";

interface UseChatListShortcutsOptions {
	/** In the order the sidebar shows them. */
	chatIds: string[];
	activeChatId: string | null;
	onOpen: (chatId: string) => void;
}

/** The keys that step through workspaces step through chats while a chat is open. */
export function useChatListShortcuts({
	chatIds,
	activeChatId,
	onOpen,
}: UseChatListShortcutsOptions) {
	const step = (by: 1 | -1) => {
		if (activeChatId === null) return;
		const index = chatIds.indexOf(activeChatId);
		const from = index === -1 && by === -1 ? 0 : index;
		const next = chatIds.at((from + by) % chatIds.length);
		if (next && next !== activeChatId) onOpen(next);
	};
	const enabled = activeChatId !== null;
	useHotkey("PREV_WORKSPACE", () => step(-1), { enabled });
	useHotkey("NEXT_WORKSPACE", () => step(1), { enabled });
}
