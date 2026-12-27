import { describe, expect, test } from "bun:test";
import { checkFlow, parseChord } from "./cdp-flow";

describe("parseChord", () => {
	test("keeps each modifier, with short names", () => {
		expect(parseChord("Cmd+Enter")).toMatchObject({
			key: "Enter",
			modifiers: 4,
		});
		expect(parseChord("Ctrl+Shift+PageUp").modifiers).toBe(10);
	});

	test("gives digits and punctuation the code that hotkeys read", () => {
		expect(parseChord("Meta+1")).toMatchObject({ code: "Digit1", vk: 49 });
		expect(parseChord("Control+/")).toMatchObject({ code: "Slash", vk: 191 });
	});

	test("sends text only when the chord types a character", () => {
		expect(parseChord("Shift+a").text).toBe("A");
		expect(parseChord("Shift+/")).toMatchObject({ key: "?", text: "?" });
		expect(parseChord("Control+Shift+1")).toMatchObject({
			key: "!",
			code: "Digit1",
			text: undefined,
		});
		expect(parseChord("Control+A")).toMatchObject({
			key: "a",
			text: undefined,
		});
	});

	test("rejects a modifier or key it does not know", () => {
		expect(() => parseChord("Super+A")).toThrow("unknown modifier");
		expect(() => parseChord("Meta")).toThrow("unknown key");
	});
});

describe("checkFlow", () => {
	test("accepts a flow of valid steps", () => {
		expect(
			checkFlow([
				{ click: "button=Save", within: "dialog=", timeout: 500 },
				{ drag: ".row", nth: 3, to: ".row", toNth: 1 },
				{ waitFor: ".row", count: 0 },
				{ press: "Escape", optional: true },
			]),
		).toEqual([]);
	});

	test("rejects a flow that is not an array", () => {
		expect(checkFlow({ steps: [] })).toHaveLength(1);
	});

	test("rejects a step with two actions or a key it does not know", () => {
		expect(checkFlow([{ click: "a", type: "b" }])[0]).toContain("2 actions");
		expect(checkFlow([{ click: "a", optinal: true }])[0]).toContain("optinal");
	});

	test("rejects a timeout that is not finite or that the step ignores", () => {
		expect(
			checkFlow([{ waitFor: ".row", timeout: Number.POSITIVE_INFINITY }]),
		).toHaveLength(1);
		expect(checkFlow([{ screenshot: "state", timeout: 100 }])).toHaveLength(1);
		expect(checkFlow([{ screenshot: { toString: null } }])).toHaveLength(1);
	});

	test("rejects an option on a step that ignores it", () => {
		expect(checkFlow([{ waitGone: ".row", count: 2 }])).toHaveLength(1);
		expect(checkFlow([{ waitFor: ".row", count: 2, nth: 1 }])).toHaveLength(1);
		expect(checkFlow([{ click: ".row", nth: 0 }])).toHaveLength(1);
	});
});
