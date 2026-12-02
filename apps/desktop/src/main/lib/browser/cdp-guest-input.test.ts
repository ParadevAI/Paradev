import { describe, expect, test } from "bun:test";
import { isGuestPointerPress, planGuestKeyEvent } from "./cdp-guest-input";

describe("planGuestKeyEvent", () => {
	test("a key press with text becomes a key down and a char", () => {
		expect(
			planGuestKeyEvent({ type: "keyDown", key: "a", text: "a" })?.events,
		).toEqual([
			{ type: "keyDown", keyCode: "a", modifiers: [] },
			{ type: "char", keyCode: "a", modifiers: [] },
		]);
	});

	test("Enter keeps the carriage return that submits a form", () => {
		expect(
			planGuestKeyEvent({
				type: "keyDown",
				key: "Enter",
				code: "Enter",
				text: "\r",
				windowsVirtualKeyCode: 13,
			})?.events,
		).toEqual([
			{ type: "keyDown", keyCode: "Enter", modifiers: [] },
			{ type: "char", keyCode: "\r", modifiers: [] },
		]);
	});

	test("Tab sent with a tab character moves focus and types nothing", () => {
		expect(
			planGuestKeyEvent({
				type: "keyDown",
				key: "Tab",
				code: "Tab",
				text: "\t",
				windowsVirtualKeyCode: 9,
			}),
		).toEqual({
			events: [{ type: "keyDown", keyCode: "Tab", modifiers: [] }],
			insertText: null,
			editCommands: [],
		});
	});

	test("Command+A on macOS selects all, and stays a plain key elsewhere", () => {
		const selectAll = {
			type: "rawKeyDown",
			key: "a",
			code: "KeyA",
			modifiers: 4,
			windowsVirtualKeyCode: 65,
		};
		expect(planGuestKeyEvent(selectAll, "darwin")?.editCommands).toEqual([
			"selectAll",
		]);
		expect(planGuestKeyEvent(selectAll, "linux")?.editCommands).toEqual([]);
	});

	test("the modifier mask becomes named modifiers", () => {
		expect(
			planGuestKeyEvent({ type: "rawKeyDown", key: "ArrowLeft", modifiers: 9 })
				?.events,
		).toEqual([
			{ type: "keyDown", keyCode: "Left", modifiers: ["alt", "shift"] },
		]);
	});

	test("a key named only by its code or virtual key code still resolves", () => {
		expect(
			planGuestKeyEvent({ type: "keyUp", code: "KeyQ" })?.events[0]?.keyCode,
		).toBe("q");
		expect(
			planGuestKeyEvent({ type: "keyUp", windowsVirtualKeyCode: 8 })?.events[0]
				?.keyCode,
		).toBe("Backspace");
	});

	test("text a char event cannot carry goes through the input method", () => {
		const plan = planGuestKeyEvent({ type: "keyDown", key: "é", text: "é" });
		expect(plan?.events).toEqual([]);
		expect(plan?.insertText).toBe("é");
	});

	test("an editing command replaces the text of its shortcut", () => {
		const plan = planGuestKeyEvent({
			type: "keyDown",
			key: "a",
			text: "a",
			modifiers: 4,
			commands: ["selectAll", "unknownCommand"],
		});
		expect(plan?.editCommands).toEqual(["selectAll"]);
		expect(plan?.events).toEqual([
			{ type: "keyDown", keyCode: "a", modifiers: ["meta"] },
		]);
	});

	test("a key with no name and no text cannot be sent", () => {
		expect(planGuestKeyEvent({ type: "keyDown", key: "Dead" })).toBeNull();
		expect(planGuestKeyEvent({ type: "keyUp" })).toBeNull();
	});
});

describe("isGuestPointerPress", () => {
	test("only presses count, not moves or releases", () => {
		const press = (type: string) =>
			isGuestPointerPress("Input.dispatchMouseEvent", { type });
		expect(press("mousePressed")).toBe(true);
		expect(press("mouseMoved")).toBe(false);
		expect(press("mouseReleased")).toBe(false);
		expect(
			isGuestPointerPress("Input.dispatchTouchEvent", { type: "touchStart" }),
		).toBe(true);
		expect(isGuestPointerPress("Input.synthesizeTapGesture", {})).toBe(true);
	});
});
