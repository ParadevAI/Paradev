import type { Platform, ShortcutBinding } from "renderer/hotkeys";
import { HOTKEYS_REGISTRY } from "renderer/hotkeys/registry";
import { bindingsEqual } from "renderer/hotkeys/utils/binding";

export function resolveNewTabKind(
	target: EventTarget | null,
	platform: Platform,
	chatBinding: ShortcutBinding | null,
): "chat" | "terminal" {
	if (
		platform === "mac" &&
		bindingsEqual(chatBinding, HOTKEYS_REGISTRY.NEW_CHAT.key.mac) &&
		target instanceof Element &&
		target.closest("[data-terminal-pane]")
	) {
		return "terminal";
	}
	return "chat";
}
