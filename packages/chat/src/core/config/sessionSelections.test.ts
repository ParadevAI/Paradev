import { expect, test } from "bun:test";
import {
	isSelectionCategory,
	selectionCategoryOf,
	sessionSelections,
} from "./sessionSelections";

test("only the model, effort, mode and fast categories are selections", () => {
	expect(isSelectionCategory("thought_level")).toBe(true);
	expect(isSelectionCategory("fast")).toBe(true);
	expect(isSelectionCategory("constructor")).toBe(false);
	expect(isSelectionCategory("collaboration_mode")).toBe(false);
	expect(isSelectionCategory(undefined)).toBe(false);
});

const fast = {
	id: "fast",
	label: "Fast mode",
	currentValue: "on",
	options: [
		{ id: "off", label: "Off" },
		{ id: "on", label: "On" },
	],
};

test("fast mode is a selection by its id, not its category", () => {
	expect(selectionCategoryOf(fast)).toBe("fast");
	expect(
		selectionCategoryOf({ ...fast, id: "fast-mode", category: "model_config" }),
	).toBe("fast");
	expect(selectionCategoryOf({ ...fast, id: "turbo" })).toBeUndefined();
	expect(
		selectionCategoryOf({ ...fast, id: "speed", category: "fast" }),
	).toBeUndefined();
	expect(
		sessionSelections({
			status: "idle",
			harness: "claude-acp",
			configOptions: [fast],
		}),
	).toEqual({
		fast: "on",
	});
});

test("a resumed chat keeps the active Codex speed regardless of option order", () => {
	const speed = (configOptions: (typeof fast)[]) =>
		sessionSelections({ status: "idle", harness: "codex-acp", configOptions })
			.fast;
	const regular = { ...fast, id: "fast-mode" };
	const ultra = { ...fast, id: "ultrafast-mode" };
	expect(speed([{ ...regular, currentValue: "off" }, ultra])).toBe("ultrafast");
	expect(speed([{ ...ultra, currentValue: "off" }, regular])).toBe("on");
	expect(speed([{ ...ultra, currentValue: "off" }])).toBe("off");
	expect(speed([{ ...ultra, options: [] }])).toBeUndefined();
});
