import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { TerminalAgentBinding } from "../../terminal-agents/types";
import {
	agentTurnInProgress,
	clientRequestSince,
	startSandboxKeepalive,
} from "./sandbox-keepalive";

const HOUR = 60 * 60_000;

function binding(patch: Partial<TerminalAgentBinding>): TerminalAgentBinding {
	return {
		terminalId: "t1",
		workspaceId: "w1",
		agentId: "claude",
		startedAt: 0,
		lastEventAt: 0,
		lastEventType: "Start",
		...patch,
	} as TerminalAgentBinding;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("startSandboxKeepalive", () => {
	test("pings once per interval while the box is busy, and not when it is idle", async () => {
		let busy = false;
		const pings: number[] = [];
		const stop = startSandboxKeepalive({
			intervalMs: 30,
			busy: [() => false, () => busy],
			keepalive: async (pingsEveryMs) => {
				pings.push(pingsEveryMs);
			},
		});
		jest.advanceTimersByTime(60);
		await Promise.resolve();
		expect(pings).toEqual([]);

		busy = true;
		jest.advanceTimersByTime(30);
		await Promise.resolve();
		jest.advanceTimersByTime(30);
		await Promise.resolve();
		expect(pings).toEqual([30, 30]);
		stop();
	});
});

describe("busy checks", () => {
	test("an agent turn in progress counts, unless it ended, stopped, or a terminal turn went quiet for 4 h", () => {
		const now = 5 * HOUR;
		const busy = (b: TerminalAgentBinding) =>
			agentTurnInProgress(() => [b])(now);

		expect(busy(binding({ lastEventAt: now - HOUR }))).toBe(true);
		expect(
			busy(
				binding({
					lastEventAt: now - HOUR,
					lastEventType: "PermissionRequest",
				}),
			),
		).toBe(true);
		expect(
			busy(binding({ lastEventAt: now - HOUR, lastEventType: "Stop" })),
		).toBe(false);
		expect(busy(binding({ lastEventAt: now - HOUR, endedAt: now }))).toBe(
			false,
		);
		expect(busy(binding({ lastEventAt: now - 4 * HOUR }))).toBe(false);
		expect(
			busy(binding({ lastEventAt: now - 4 * HOUR, chatSessionId: "c1" })),
		).toBe(true);
	});

	test("a client request counts for one interval", () => {
		const check = clientRequestSince(() => 1_000, 300);
		expect(check(1_299)).toBe(true);
		expect(check(1_300)).toBe(false);
	});
});
