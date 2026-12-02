import { describe, expect, test } from "bun:test";
import { createAgentFocusReturn } from "./agentFocusReturn";

function element() {
	const calls: string[] = [];
	return {
		calls,
		isConnected: true,
		focus: () => {
			calls.push("focus");
		},
		blur: () => {
			calls.push("blur");
		},
	};
}

function setup() {
	let time = 1000;
	const focusReturn = createAgentFocusReturn({
		now: () => time,
		graceMs: 100,
	});
	return {
		focusReturn,
		advance: (ms: number) => {
			time += ms;
		},
		terminal: element(),
		webview: element(),
	};
}

describe("agentFocusReturn", () => {
	test("gives focus back when the agent's press pulled it into the webview", () => {
		const { focusReturn, advance, terminal, webview } = setup();
		advance(5);
		focusReturn.webviewFocused("pane", webview, terminal);
		focusReturn.agentPressed("pane", 1000, webview, true);
		expect(terminal.calls).toEqual(["focus"]);
	});

	test("gives focus back when the focus event arrives after the press ends", () => {
		const { focusReturn, advance, terminal, webview } = setup();
		focusReturn.agentPressed("pane", 1000, webview, false);
		advance(20);
		focusReturn.webviewFocused("pane", webview, terminal);
		expect(terminal.calls).toEqual(["focus"]);
	});

	test("leaves focus alone when the user was already in the webview", () => {
		const { focusReturn, advance, terminal, webview } = setup();
		focusReturn.webviewFocused("pane", webview, terminal);
		advance(5000);
		focusReturn.agentPressed("pane", 6000, webview, true);
		expect(terminal.calls).toEqual([]);
		expect(webview.calls).toEqual([]);
	});

	test("leaves a later click by the user alone", () => {
		const { focusReturn, advance, terminal, webview } = setup();
		focusReturn.agentPressed("pane", 1000, webview, false);
		advance(101);
		focusReturn.webviewFocused("pane", webview, terminal);
		expect(terminal.calls).toEqual([]);
	});

	test("blurs the webview when nothing had focus before the press", () => {
		const { focusReturn, webview } = setup();
		focusReturn.webviewFocused("pane", webview, null);
		focusReturn.agentPressed("pane", 1000, webview, true);
		expect(webview.calls).toEqual(["blur"]);
	});
});
