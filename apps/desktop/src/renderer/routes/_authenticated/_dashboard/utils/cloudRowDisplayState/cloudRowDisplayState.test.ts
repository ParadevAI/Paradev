import { describe, expect, test } from "bun:test";
import { cloudRowDisplayState } from "./cloudRowDisplayState";

const REPORTED_AT = new Date("2026-10-20T11:00:00Z");

function row(
	overrides: Partial<Parameters<typeof cloudRowDisplayState>[0]> = {},
): Parameters<typeof cloudRowDisplayState>[0] {
	return {
		status: "awake",
		failureReason: null,
		agentStatus: null,
		agentStatusAt: null,
		...overrides,
	};
}

describe("cloudRowDisplayState", () => {
	test("an awake row has no sandbox state, so the agent's status shows", () => {
		expect(cloudRowDisplayState(row({ agentStatus: "working" }))).toEqual({
			sandbox: null,
			agentStatus: "working",
		});
	});

	test("an asleep row reads asleep", () => {
		const { sandbox } = cloudRowDisplayState(row({ status: "asleep" }));
		expect(sandbox?.status).toBe("asleep");
		expect(sandbox?.label.message).toBe("Cloud workspace: asleep");
	});

	test("a provisioning row is being created", () => {
		expect(
			cloudRowDisplayState(row({ status: "provisioning" })).sandbox?.label
				.message,
		).toBe("Creating the sandbox");
	});

	test("archived and its old name both read archived", () => {
		expect(
			cloudRowDisplayState(row({ status: "archived" })).sandbox?.status,
		).toBe("archived");
		expect(
			cloudRowDisplayState(row({ status: "deleted" })).sandbox?.status,
		).toBe("archived");
	});

	test("a failed row is labelled by its failure reason", () => {
		const label = (
			failureReason: Parameters<
				typeof cloudRowDisplayState
			>[0]["failureReason"],
		) =>
			cloudRowDisplayState(row({ status: "failed", failureReason })).sandbox
				?.label.message;
		expect(label("usage_limit")).toBe(
			"The organization reached its usage limit.",
		);
		expect(label("needs_paid_plan")).toBe(
			"Cloud workspaces need a paid plan. Upgrade in Settings, Billing to start one.",
		);
		expect(label("snapshot_expired")).toBe(
			"This workspace's files could not be kept, so it can't start again.",
		);
		expect(label(null)).toBe("Sandbox stopped responding");
	});

	test("a finished agent is unread until the reported time has been seen", () => {
		const finished = row({ agentStatus: "review", agentStatusAt: REPORTED_AT });
		expect(cloudRowDisplayState(finished).agentStatus).toBe("review");
		expect(
			cloudRowDisplayState(finished, { seenAt: REPORTED_AT.getTime() })
				.agentStatus,
		).toBe("idle");
	});

	test("a manual unread mark reads as finished, but never hides live work", () => {
		expect(
			cloudRowDisplayState(row(), { isMarkedUnread: true }).agentStatus,
		).toBe("review");
		expect(
			cloudRowDisplayState(row({ agentStatus: "working" }), {
				isMarkedUnread: true,
			}).agentStatus,
		).toBe("working");
	});
});
