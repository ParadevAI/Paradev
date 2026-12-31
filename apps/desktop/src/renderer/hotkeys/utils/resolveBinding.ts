import { canonicalizeChord } from "shared/hotkey-chord";
import { HOTKEYS_REGISTRY, type HotkeyId, PLATFORM } from "../registry";
import type { Platform, ShortcutBinding } from "../types";
import { bindingToDispatchChord, serializeBinding } from "./binding";

const previousMacKeys = {
	NEW_GROUP: serializeBinding({ mode: "logical", chord: "meta+t" }),
	NEW_CHAT: serializeBinding({ mode: "logical", chord: "meta+shift+j" }),
};

export function resolveBinding(
	id: HotkeyId,
	overrides: Record<string, ShortcutBinding | null>,
	layout: ReadonlyMap<string, string> | null,
	platform: Platform = PLATFORM,
): ShortcutBinding | null {
	if (id in overrides) return overrides[id] ?? null;
	const key = HOTKEYS_REGISTRY[id]?.key[platform] ?? null;
	if (platform !== "mac" || (id !== "NEW_GROUP" && id !== "NEW_CHAT"))
		return key;

	const taken = new Set<string>();
	for (const binding of Object.values(overrides)) {
		const chord = bindingToDispatchChord(binding, layout);
		if (chord) taken.add(canonicalizeChord(chord));
	}
	if (!taken.size) return key;
	const inUse = (binding: ShortcutBinding) => {
		const chord = bindingToDispatchChord(binding, layout);
		return !!chord && taken.has(canonicalizeChord(chord));
	};
	for (const tab of ["NEW_GROUP", "NEW_CHAT"] as const) {
		if (!(tab in overrides) && inUse(HOTKEYS_REGISTRY[tab].key.mac)) {
			const previous = previousMacKeys[id];
			return inUse(previous) ? null : previous;
		}
	}
	return key;
}
