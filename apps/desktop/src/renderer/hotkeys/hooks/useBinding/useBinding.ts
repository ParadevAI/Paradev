import type { HotkeyId } from "../../registry";
import { useHotkeyOverridesStore } from "../../stores/hotkeyOverridesStore";
import {
	getEffectiveLayoutMap,
	useEffectiveLayoutMap,
} from "../../stores/keyboardPreferencesStore";
import type { ShortcutBinding } from "../../types";
import { bindingToDispatchChord } from "../../utils/binding";
import { resolveBinding } from "../../utils/resolveBinding";

/**
 * Reactive: get the effective binding for a hotkey (override ?? default).
 * Returns the raw stored shape — bare chord string (legacy / shipped
 * defaults, treated as physical mode) or v2 object. Use `parseBinding` to
 * normalize.
 */
export function useBinding(id: HotkeyId): ShortcutBinding | null {
	const layout = useEffectiveLayoutMap();
	return useHotkeyOverridesStore((state) =>
		resolveBinding(id, state.overrides, layout),
	);
}

/** Imperative version of {@link useBinding} for non-React contexts. */
export function getBinding(id: HotkeyId): ShortcutBinding | null {
	return resolveBinding(
		id,
		useHotkeyOverridesStore.getState().overrides,
		getEffectiveLayoutMap(),
	);
}

/**
 * Imperative dispatch-form chord (event.code-based, layout-translated for
 * logical bindings). Use when synthesizing KeyboardEvents that should match
 * the same registration `useHotkey` makes — otherwise the event won't fire
 * the bound handler on non-US layouts.
 */
export function getDispatchChord(id: HotkeyId): string | null {
	return bindingToDispatchChord(getBinding(id), getEffectiveLayoutMap());
}

export function useDispatchChord(id: HotkeyId): string | null {
	return bindingToDispatchChord(useBinding(id), useEffectiveLayoutMap());
}
