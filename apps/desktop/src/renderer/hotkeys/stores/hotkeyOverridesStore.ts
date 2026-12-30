import { canonicalizeChord } from "shared/hotkey-chord";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { PLATFORM } from "../registry";
import type { Platform, ShortcutBinding } from "../types";
import { parseBinding, serializeBinding } from "../utils/binding";

interface HotkeyOverridesState {
	/** Per-hotkey-id override. `null` = explicit unassignment. Stored as the
	 *  ShortcutBinding shape: bare string for physical-mode bindings (legacy
	 *  + shipped defaults), v2 object for logical / named modes. */
	overrides: Record<string, ShortcutBinding | null>;
	setOverride: (id: string, binding: ShortcutBinding | null) => void;
	resetOverride: (id: string) => void;
	resetAll: () => void;
}

type PersistedOverrides = Pick<HotkeyOverridesState, "overrides">;

export function migrateHotkeyOverrides(
	persisted: unknown,
	version: number,
	platform: Platform = PLATFORM,
): PersistedOverrides {
	let state = persisted as PersistedOverrides;
	if (!state?.overrides || version >= 2) return state;
	if (version < 1 && "UNDO_ARCHIVE_WORKSPACE" in state.overrides) {
		const { UNDO_ARCHIVE_WORKSPACE, ...overrides } = state.overrides;
		state = { overrides: { ...overrides, UNDO: UNDO_ARCHIVE_WORKSPACE } };
	}
	if (platform !== "mac") return state;

	const { overrides } = state;
	const taken = new Set(
		Object.values(overrides).flatMap((binding) =>
			binding ? [canonicalizeChord(parseBinding(binding).chord)] : [],
		),
	);
	if (
		(!("NEW_GROUP" in overrides) &&
			taken.has(canonicalizeChord("meta+shift+t"))) ||
		(!("NEW_CHAT" in overrides) && taken.has(canonicalizeChord("meta+t")))
	) {
		return {
			overrides: {
				NEW_GROUP: serializeBinding({ mode: "logical", chord: "meta+t" }),
				NEW_CHAT: serializeBinding({ mode: "logical", chord: "meta+shift+j" }),
				...overrides,
			},
		};
	}
	return state;
}

export const useHotkeyOverridesStore = create<HotkeyOverridesState>()(
	persist(
		(set) => ({
			overrides: {},
			setOverride: (id, keys) =>
				set((state) => ({
					overrides: { ...state.overrides, [id]: keys },
				})),
			resetOverride: (id) =>
				set((state) => {
					const next = { ...state.overrides };
					delete next[id];
					return { overrides: next };
				}),
			resetAll: () => set({ overrides: {} }),
		}),
		{
			name: "hotkey-overrides",
			storage: createJSONStorage(() => localStorage),
			partialize: (state) => ({ overrides: state.overrides }),
			version: 2,
			migrate: migrateHotkeyOverrides,
		},
	),
);
