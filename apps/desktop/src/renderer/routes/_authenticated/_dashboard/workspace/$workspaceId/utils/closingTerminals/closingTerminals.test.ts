import { describe, expect, it } from "bun:test";
import {
	getClosingTerminalIdsKey,
	isTerminalClosing,
	markTerminalClosing,
	subscribeClosingTerminals,
	takeAbandonedTerminalCloses,
	unmarkTerminalClosing,
} from "./closingTerminals";

describe("closingTerminals", () => {
	it("hides a terminal while it closes and shows it again after", () => {
		const keys: string[] = [];
		const unsubscribe = subscribeClosingTerminals(() =>
			keys.push(getClosingTerminalIdsKey()),
		);

		markTerminalClosing("workspace-1", "terminal-1");
		expect(isTerminalClosing("terminal-1")).toBe(true);
		unmarkTerminalClosing("terminal-1");
		expect(isTerminalClosing("terminal-1")).toBe(false);
		unsubscribe();

		expect(keys).toEqual(['["terminal-1"]', "[]"]);
	});

	it("does not treat a close this window started as abandoned", () => {
		markTerminalClosing("workspace-1", "terminal-2");
		const muchLater = Date.now() + 10 * 60_000;

		expect(takeAbandonedTerminalCloses("workspace-1", muchLater)).toEqual([]);
		unmarkTerminalClosing("terminal-2");
	});
});
