import { describe, expect, it } from "bun:test";
import {
	getClosingTerminalIdsKey,
	isTerminalClosing,
	markTerminalClosing,
	msUntilNextAbandonedTerminalClose,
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

	it("takes a close left by a window that is gone once it is old enough", () => {
		const closedAt = Date.now();
		localStorage.setItem(
			"closing-terminals-v1",
			JSON.stringify([
				{ workspaceId: "workspace-1", terminalId: "terminal-3", closedAt },
			]),
		);
		window.dispatchEvent(
			new StorageEvent("storage", { key: "closing-terminals-v1" }),
		);

		expect(takeAbandonedTerminalCloses("workspace-1", closedAt + 1000)).toEqual(
			[],
		);
		expect(
			msUntilNextAbandonedTerminalClose("workspace-1", closedAt + 1000),
		).toBe(59_000);
		expect(
			takeAbandonedTerminalCloses("workspace-1", closedAt + 60_000),
		).toEqual(["terminal-3"]);
		expect(msUntilNextAbandonedTerminalClose("workspace-1")).toBeNull();
		unmarkTerminalClosing("terminal-3");
	});
});
