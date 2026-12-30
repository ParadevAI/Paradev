import {
	bindingsEqual,
	getBinding,
	HOTKEYS,
	PLATFORM,
	type Platform,
	useHotkey,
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
	isDefault: boolean,
	pane: string,
) {
	if (id === "NEW_GROUP") return "terminal";
	if (platform === "mac" && isDefault) {
		return pane === "terminal" ? "terminal" : "chat";
	}
	return id === "NEW_CHAT" ? "chat" : "terminal";
}

export function splitRightPaneKind(pane: string) {
	return shortcutPaneKind(
		"SPLIT_RIGHT",
		PLATFORM,
		isDefaultBinding("SPLIT_RIGHT"),
		pane,
	);
}

function isDefaultBinding(id: Shortcut) {
	return bindingsEqual(getBinding(id), HOTKEYS[id].key);
}

export function useTabShortcut(
	id: Shortcut,
	open: (kind: "chat" | "terminal") => void,
) {
	useHotkey(id, () => {
		const pane = focusedPane();
		const isDefault = isDefaultBinding(id);
		const kind = shortcutPaneKind(id, PLATFORM, isDefault, pane);
		if (id !== "SPLIT_RIGHT" && isTabShortcutStudyActive(Date.now())) {
			track(TAB_SHORTCUT_EVENT, {
				action: kind === "chat" ? "new_chat" : "new_terminal",
				focused_pane: pane,
				is_default: isDefault,
			});
		}
		open(kind);
	});
}
