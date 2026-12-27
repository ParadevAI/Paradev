import { afterEach, describe, expect, it } from "bun:test";
import { replayWithKeyboardHandOff } from "./keyboardHandOff";

function harness(replay: () => boolean) {
	const frames: Array<() => void> = [];
	const calls: string[] = [];
	replayWithKeyboardHandOff({
		replay,
		focusHost: () => calls.push("host"),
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

	it("gives the keyboard to the window when the shortcut opens host UI", () => {
		const { calls } = harness(() => {
			openInput();
			return true;
		});
		expect(calls).toEqual(["host"]);
	});

	it("gives the keyboard to the window when host UI opens some frames later", () => {
		const { calls, runFrames } = harness(() => {
			return true;
		});
		expect(calls).toEqual([]);
		openInput();
		runFrames();
		expect(calls).toEqual(["host"]);
	});

	it("leaves the keyboard in the page when the shortcut opens nothing", () => {
		const { calls, runFrames } = harness(() => true);
		runFrames();
		expect(calls).toEqual([]);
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
