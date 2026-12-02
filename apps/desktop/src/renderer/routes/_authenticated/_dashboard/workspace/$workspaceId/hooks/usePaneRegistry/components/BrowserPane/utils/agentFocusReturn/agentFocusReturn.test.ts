import { describe, expect, test } from "bun:test";
import { createAgentFocusReturn } from "./agentFocusReturn";

function element(name: string, page: { active: unknown }) {
	const self = {
		name,
		isConnected: true,
		focus: () => {
			page.active = self;
		},
		blur: () => {
			page.active = null;
		},
	};
	return self;
}

function setup() {
	const page: { active: ReturnType<typeof element> | null } = { active: null };
	const timers: Array<() => void> = [];
	const focusReturn = createAgentFocusReturn({
		activeElement: () => page.active,
		graceMs: 30,
		stepMs: 10,
		schedule: (callback) => {
			timers.push(callback);
		},
	});
	const terminal = element("terminal", page);
	const webview = element("webview", page);
	return {
		page,
		focusReturn,
		terminal,
		webview,
		tick: () => timers.shift()?.(),
		pending: () => timers.length,
	};
}

describe("agentFocusReturn", () => {
	test("gives focus back when the press pulled it into the webview", () => {
		const { page, focusReturn, terminal, webview } = setup();
		page.active = terminal;
		focusReturn.pressStarted("pane", webview);
		page.active = webview;
		focusReturn.pressEnded("pane", webview, true);
		expect(page.active).toBe(terminal);
	});

	test("gives focus back when the webview takes it after the press ends", () => {
		const { page, focusReturn, terminal, webview, tick } = setup();
		page.active = terminal;
		focusReturn.pressStarted("pane", webview);
		focusReturn.pressEnded("pane", webview, true);
		page.active = webview;
		tick();
		expect(page.active).toBe(terminal);
	});

	test("leaves focus alone when the user was already in the webview", () => {
		const { page, focusReturn, webview, tick } = setup();
		page.active = webview;
		focusReturn.pressStarted("pane", webview);
		focusReturn.pressEnded("pane", webview, true);
		tick();
		expect(page.active).toBe(webview);
	});

	test("a second press before the first is settled keeps the first origin", () => {
		const { page, focusReturn, terminal, webview } = setup();
		page.active = terminal;
		focusReturn.pressStarted("pane", webview);
		page.active = webview;
		focusReturn.pressStarted("pane", webview);
		focusReturn.pressEnded("pane", webview, true);
		focusReturn.pressEnded("pane", webview, true);
		expect(page.active).toBe(terminal);
	});

	test("stops watching after the grace time, so a later click by the user stays", () => {
		const { page, focusReturn, terminal, webview, tick, pending } = setup();
		page.active = terminal;
		focusReturn.pressStarted("pane", webview);
		focusReturn.pressEnded("pane", webview, true);
		while (pending() > 0) tick();
		page.active = webview;
		expect(pending()).toBe(0);
		expect(page.active).toBe(webview);
	});

	test("does not give focus back for a press that asks to keep it", () => {
		const { page, focusReturn, terminal, webview, pending } = setup();
		page.active = terminal;
		focusReturn.pressStarted("pane", webview);
		page.active = webview;
		focusReturn.pressEnded("pane", webview, false);
		expect(page.active).toBe(webview);
		expect(pending()).toBe(0);
	});

	test("blurs the agent's webview before it focuses another webview the user was in", () => {
		const { page, focusReturn, webview } = setup();
		const calls: string[] = [];
		const other = element("webview-other", page);
		const agentPane = {
			...webview,
			blur: () => {
				calls.push("blur agent pane");
			},
		};
		other.focus = () => {
			calls.push("focus user pane");
		};
		page.active = other;
		focusReturn.pressStarted("pane", agentPane);
		page.active = agentPane;
		focusReturn.pressEnded("pane", agentPane, true);
		expect(calls).toEqual(["blur agent pane", "focus user pane"]);
	});

	test("blurs the webview when nothing had focus before the press", () => {
		const { page, focusReturn, webview } = setup();
		focusReturn.pressStarted("pane", webview);
		page.active = webview;
		focusReturn.pressEnded("pane", webview, true);
		expect(page.active).toBeNull();
	});
});
