import {
	bindingsEqual,
	getBinding,
	HOTKEYS,
	PLATFORM,
	type Platform,
	useHotkey,
	useHotkeyOverridesStore,
} from "renderer/hotkeys";
import { track } from "renderer/lib/analytics";
import {
	isTabShortcutStudyActive,
	TAB_SHORTCUT_EVENT,
} from "renderer/lib/analytics/tabShortcut";
import { browserRuntimeRegistry } from "../usePaneRegistry/components/BrowserPane/browserRuntimeRegistry";

function focusedPane() {
	const kind = document.activeElement
		?.closest("[data-pane-kind]")
		?.getAttribute("data-pane-kind");
	if (!kind)
		return browserRuntimeRegistry.getFocusedPaneId() ? "browser" : "none";
	if (kind === "chat-v3") return "chat";
	return ["terminal", "file", "diff", "browser"].includes(kind)
		? kind
		: "other";
}

type Shortcut = "NEW_CHAT" | "NEW_GROUP" | "SPLIT_RIGHT";

export function shortcutPaneKind(
	id: Shortcut,
	platform: Platform,
	pane: string,
) {
	if (id === "NEW_GROUP") return "terminal";
	if (
		platform === "mac" &&
		!(id in useHotkeyOverridesStore.getState().overrides) &&
		bindingsEqual(getBinding(id), HOTKEYS[id].key)
	) {
		return pane === "terminal" ? "terminal" : "chat";
	}
	return id === "NEW_CHAT" ? "chat" : "terminal";
}

export function splitRightPaneKind(pane: string) {
	return shortcutPaneKind("SPLIT_RIGHT", PLATFORM, pane);
}

export function useTabShortcut(
	id: Shortcut,
	open: (kind: "chat" | "terminal") => void,
) {
	useHotkey(id, () => {
		const pane = focusedPane();
		const kind = shortcutPaneKind(id, PLATFORM, pane);
		if (id !== "SPLIT_RIGHT" && isTabShortcutStudyActive(Date.now())) {
			track(TAB_SHORTCUT_EVENT, {
				action: kind === "chat" ? "new_chat" : "new_terminal",
				focused_pane: pane,
				is_default: bindingsEqual(getBinding(id), HOTKEYS[id].key),
			});
		}
		open(kind);
	});
}
