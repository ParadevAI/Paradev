import {
	afterEach,
	beforeEach,
	describe,
	expect,
	jest,
	spyOn,
	test,
} from "bun:test";
import type { TerminalAgentBinding } from "../../terminal-agents/types";
import {
	agentTurnInProgress,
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

const MINUTE = 60_000;

async function settle() {
	for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe("startSandboxKeepalive", () => {
	test("use that begins 4 min before expiry keeps the box awake, with one ping per 5 min", async () => {
		const bootAt = Date.now();
		let expiresAt = bootAt + 15 * MINUTE;
		let busy = false;
		let pings = 0;
		const keepalive = startSandboxKeepalive({
			busy: { test: () => busy },
			keepalive: async () => {
				expect(Date.now()).toBeLessThan(expiresAt);
				pings += 1;
				expiresAt = Math.max(expiresAt, Date.now() + 15 * MINUTE);
			},
		});
		for (let minute = 1; minute <= 40; minute++) {
			if (minute === 11) busy = true;
			jest.advanceTimersByTime(MINUTE);
			await settle();
			expect(Date.now()).toBeLessThan(expiresAt);
		}
		expect(pings).toBe(6);
		keepalive.stop();
	});

	test("a client request pings at once", async () => {
		let pings = 0;
		const keepalive = startSandboxKeepalive({
			busy: {},
			keepalive: async () => {
				pings += 1;
			},
		});
		jest.advanceTimersByTime(30 * MINUTE);
		await settle();
		expect(pings).toBe(0);
		keepalive.noteClientRequest();
		await settle();
		expect(pings).toBe(1);
		keepalive.stop();
	});

	test("a ping names each kind of use in progress, and a check that throws does not stop it", async () => {
		const pings: string[][] = [];
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		const keepalive = startSandboxKeepalive({
			busy: {
				agent_turn: () => true,
				agent_job: () => false,
				broken: () => {
					throw new Error("db closed");
				},
			},
			keepalive: async ({ busy }) => {
				pings.push(busy);
			},
		});
		keepalive.noteClientRequest();
		await settle();
		keepalive.stop();
		warn.mockRestore();
		expect(pings).toEqual([["client_request", "agent_turn"]]);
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
});
