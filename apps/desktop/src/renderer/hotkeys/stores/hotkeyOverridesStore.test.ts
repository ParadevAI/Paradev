import { describe, expect, it } from "bun:test";
import { migrateHotkeyOverrides } from "./hotkeyOverridesStore";

describe("migrateHotkeyOverrides", () => {
	it("moves an Undo Archive binding to the shared Undo hotkey", () => {
		expect(
			migrateHotkeyOverrides(
				{ overrides: { UNDO_ARCHIVE_WORKSPACE: "meta+u", NEW_TERMINAL: null } },
				0,
			),
		).toEqual({ overrides: { UNDO: "meta+u", NEW_TERMINAL: null } });
	});

	it("keeps an explicit unassignment", () => {
		expect(
			migrateHotkeyOverrides(
				{ overrides: { UNDO_ARCHIVE_WORKSPACE: null } },
				0,
			),
		).toEqual({ overrides: { UNDO: null } });
	});

	it("keeps both previous Mac tab keys when a saved binding owns Shift+Cmd+T", () => {
		const state = { overrides: { NEW_BROWSER: "shift+meta+t" } };
		expect(migrateHotkeyOverrides(state, 1, "mac").overrides).toMatchObject({
			NEW_BROWSER: "shift+meta+t",
			NEW_GROUP: { chord: "meta+t" },
			NEW_CHAT: { chord: "meta+shift+j" },
		});
		expect(migrateHotkeyOverrides(state, 1, "linux")).toBe(state);
	});

	it("keeps an explicit Mac terminal shortcut and does not bind chat to it", () => {
		const state = { overrides: { NEW_GROUP: "meta+t" } };
		expect(migrateHotkeyOverrides(state, 1, "mac").overrides).toMatchObject({
			NEW_GROUP: "meta+t",
			NEW_CHAT: { chord: "meta+shift+j" },
		});
	});

	it("leaves already-migrated state alone", () => {
		const state = { overrides: { UNDO: "meta+u" } };
		expect(migrateHotkeyOverrides(state, 1)).toBe(state);
	});
});
