import { afterEach, describe, expect, it } from "bun:test";
import { replayWithKeyboardHandOff } from "./keyboardHandOff";

function harness(replay: () => boolean) {
	const frames: Array<() => void> = [];
	const calls: string[] = [];
	replayWithKeyboardHandOff({
		replay,
		focusHost: () => calls.push("host"),
		focusPane: () => calls.push("pane"),
		nextFrame: (callback) => frames.push(callback),
	});
	return {
		calls,
		runFrames: () => {
			for (let i = 0; i < 40 && frames.length > 0; i++) frames.shift()?.();
		},
	};
}

function openInput() {
	const input = document.createElement("input");
	document.body.append(input);
	input.focus();
	return input;
}

describe("replayWithKeyboardHandOff", () => {
	afterEach(() => {
		document.body.replaceChildren();
	});

	it("gives the keyboard to the window when the shortcut opens host UI, and back to the page when that UI closes", () => {
		let input: HTMLInputElement | undefined;
		const { calls, runFrames } = harness(() => {
			input = openInput();
			return true;
		});
		expect(calls).toEqual(["host"]);

		input?.remove();
		document.dispatchEvent(new FocusEvent("focusout"));
		runFrames();
		expect(calls).toEqual(["host", "pane"]);
	});

	it("leaves the keyboard in the page when the shortcut opens nothing", () => {
		const { calls, runFrames } = harness(() => true);
		runFrames();
		expect(calls).toEqual([]);
	});

	it("does not give the keyboard back when the user leaves host UI that stays open", () => {
		let input: HTMLInputElement | undefined;
		const { calls, runFrames } = harness(() => {
			input = openInput();
			return true;
		});
		input?.blur();
		document.dispatchEvent(new FocusEvent("focusout"));
		runFrames();
		expect(calls).toEqual(["host"]);
	});

	it("does nothing when the key is not a shortcut", () => {
		const { calls, runFrames } = harness(() => {
			openInput();
			return false;
		});
		runFrames();
		expect(calls).toEqual([]);
	});
});
