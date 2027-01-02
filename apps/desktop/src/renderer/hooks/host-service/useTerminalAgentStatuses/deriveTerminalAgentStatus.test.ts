import { describe, expect, it } from "bun:test";
import { deriveTerminalAgentStatus } from "./deriveTerminalAgentStatus";

describe("deriveTerminalAgentStatus", () => {
	it("maps Start to working", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "Start", lastEventAt: 100 },
				lastSeenAt: 200,
			}),
		).toBe("working");
	});

	it("maps PermissionRequest to permission regardless of seen timestamp", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "PermissionRequest", lastEventAt: 100 },
				lastSeenAt: 200,
			}),
		).toBe("permission");
	});

	it("maps an unseen Stop to review", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "Stop", lastEventAt: 200 },
				lastSeenAt: 100,
			}),
		).toBe("review");
	});

	it("maps a never-seen Stop to review", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "Stop", lastEventAt: 100 },
				lastSeenAt: undefined,
			}),
		).toBe("review");
	});

	it("maps a seen Stop to idle", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "Stop", lastEventAt: 100 },
				lastSeenAt: 100,
			}),
		).toBe("idle");
	});

	it("maps Failed to failed regardless of seen timestamp", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "Failed", lastEventAt: 100 },
				lastSeenAt: 200,
			}),
		).toBe("failed");
	});

	it("maps Attached to idle", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "Attached", lastEventAt: 100 },
				lastSeenAt: undefined,
			}),
		).toBe("idle");
	});

	it("maps unknown event types to idle", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: { lastEventType: "SomethingNew", lastEventAt: 100 },
				lastSeenAt: undefined,
			}),
		).toBe("idle");
	});

	it("keeps a stopped turn working while a subagent runs", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: {
					lastEventType: "Stop",
					lastEventAt: 100,
					subagents: [{ id: "a1" }],
				},
				lastSeenAt: 200,
			}),
		).toBe("working");
	});

	it("keeps a stopped turn working while a background task runs", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: {
					lastEventType: "Stop",
					lastEventAt: 200,
					backgroundTasks: [
						{
							id: "shell-1",
							kind: "process",
							name: "bun run dev",
							canStop: true,
							startedAtMs: 50,
						},
					],
				},
				lastSeenAt: 100,
			}),
		).toBe("working");
	});

	it("ignores finished background subagents", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: {
					lastEventType: "Stop",
					lastEventAt: 200,
					backgroundTasks: [
						{
							id: "agent-1",
							kind: "subagent",
							name: "Explore",
							canStop: false,
							subagentStatus: "idle",
							startedAtMs: 50,
						},
					],
				},
				lastSeenAt: 100,
			}),
		).toBe("review");
	});

	it("does not hide a permission prompt behind background work", () => {
		expect(
			deriveTerminalAgentStatus({
				binding: {
					lastEventType: "PermissionRequest",
					lastEventAt: 100,
					subagents: [{ id: "a1" }],
				},
				lastSeenAt: 200,
			}),
		).toBe("permission");
	});
});
