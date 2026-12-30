import { useRef } from "react";
import { HOTKEYS, PLATFORM, useBinding, useHotkey } from "renderer/hotkeys";

export function useNewThreadHotkey() {
	const chat = useBinding("NEW_CHAT");
	const terminal = useBinding("NEW_GROUP");
	return PLATFORM === "mac" && chat && terminal === HOTKEYS.NEW_GROUP.key
		? "NEW_CHAT"
		: "NEW_GROUP";
}

interface UseThreadShortcutsOptions {
	/** False while the server has no threads. The keys that close still work. */
	enabled: boolean;
	tabs: string[];
	/** Null for the main conversation, the first tab. */
	active: string | null;
	onShow: (tab: string | null) => void;
	/** Closes the pane in front where the person is; undefined where none can close. */
	onClose: (() => void) | undefined;
	/** The same for the whole tab: one in the sidebar can be split into panes. */
	onCloseTab: (() => void) | undefined;
	onNew: () => void;
}

/** The keys that open, close and step through a workspace's tabs do the same to a chat's threads. They act in the chat, not in the list of chats. */
export function useThreadShortcuts({
	enabled,
	tabs,
	active,
	onShow,
	onClose,
	onCloseTab,
	onNew,
}: UseThreadShortcutsOptions) {
	const options = {
		enabled,
		ignoreEventWhen: () => {
			const focused = document.activeElement;
			return (
				focused !== null &&
				focused !== document.body &&
				!focused.closest("[data-pane-area]")
			);
		},
	};
	const all = [null, ...tabs];
	const step = (by: 1 | -1) => {
		const next = all.at((all.indexOf(active) + by) % all.length);
		if (next !== undefined && next !== active) onShow(next);
	};
	const jump = (index: number) => {
		const tab = all[index];
		if (tab !== undefined) onShow(tab);
	};
	// Two of these ids have the same keys unless a person changed one, and one press closes one tab.
	const closedBy = useRef<KeyboardEvent | null>(null);
	const closing =
		(close: (() => void) | undefined) => (event: KeyboardEvent) => {
			if (closedBy.current === event) return;
			closedBy.current = event;
			close?.();
		};
	const closeOptions = { ...options, enabled: !!onClose };

	useHotkey(useNewThreadHotkey(), onNew, options);
	useHotkey("CLOSE_PANE", closing(onClose), closeOptions);
	useHotkey("CLOSE_TERMINAL", closing(onClose), closeOptions);
	useHotkey("CLOSE_TAB", closing(onCloseTab), {
		...options,
		enabled: !!onCloseTab,
	});
	useHotkey("PREV_TAB", () => step(-1), options);
	useHotkey("NEXT_TAB", () => step(1), options);
	useHotkey("PREV_TAB_ALT", () => step(-1), options);
	useHotkey("NEXT_TAB_ALT", () => step(1), options);
	useHotkey("JUMP_TO_TAB_1", () => jump(0), options);
	useHotkey("JUMP_TO_TAB_2", () => jump(1), options);
	useHotkey("JUMP_TO_TAB_3", () => jump(2), options);
	useHotkey("JUMP_TO_TAB_4", () => jump(3), options);
	useHotkey("JUMP_TO_TAB_5", () => jump(4), options);
	useHotkey("JUMP_TO_TAB_6", () => jump(5), options);
	useHotkey("JUMP_TO_TAB_7", () => jump(6), options);
	useHotkey("JUMP_TO_TAB_8", () => jump(7), options);
	useHotkey("JUMP_TO_TAB_9", () => jump(8), options);
}
