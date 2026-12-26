import { useHotkey, useHotkeyOverridesStore } from "renderer/hotkeys";
import { track } from "renderer/lib/analytics";

function focusedPane() {
	const kind = document.activeElement
		?.closest("[data-pane-kind]")
		?.getAttribute("data-pane-kind");
	if (!kind) return "none";
	if (kind === "chat-v3") return "chat";
	return ["terminal", "file", "diff", "browser"].includes(kind)
		? kind
		: "other";
}

export function useTabShortcut(
	id: "NEW_CHAT" | "NEW_GROUP",
	openTab: () => void,
) {
	useHotkey(id, () => {
		track("workspace_tab_shortcut_used", {
			action: id === "NEW_CHAT" ? "new_chat" : "new_terminal",
			focused_pane: focusedPane(),
			is_default: !(id in useHotkeyOverridesStore.getState().overrides),
		});
		openTab();
	});
}
