import { expect, test } from "bun:test";
import type { PaneStatus } from "shared/tabs-types";
import { hasStateBeyondColumn } from "./hasStateBeyondColumn";

function make(overrides: {
	agentStatus?: PaneStatus;
	sandboxStatus?: "provisioning" | "failed";
	prState?: "open" | "merged";
}) {
	return {
		agentStatus: overrides.agentStatus ?? ("idle" as const),
		sandbox: overrides.sandboxStatus
			? { status: overrides.sandboxStatus }
			: null,
		type: "worktree" as const,
		pr: overrides.prState ? { state: overrides.prState } : null,
		archivedAt: null,
		archiveReason: null,
	};
}

test("a state that the column already names adds nothing", () => {
	expect(hasStateBeyondColumn(make({}))).toBe(false);
	expect(hasStateBeyondColumn(make({ agentStatus: "working" }))).toBe(false);
	expect(hasStateBeyondColumn(make({ agentStatus: "permission" }))).toBe(false);
	expect(hasStateBeyondColumn(make({ agentStatus: "review" }))).toBe(false);
	expect(hasStateBeyondColumn(make({ prState: "open" }))).toBe(false);
});

test("a failure or a sandbox that is being created says more than its column", () => {
	expect(hasStateBeyondColumn(make({ agentStatus: "failed" }))).toBe(true);
	expect(hasStateBeyondColumn(make({ sandboxStatus: "failed" }))).toBe(true);
	expect(hasStateBeyondColumn(make({ sandboxStatus: "provisioning" }))).toBe(
		true,
	);
});

test("an agent that works or waits under a merged pull request still shows", () => {
	expect(
		hasStateBeyondColumn(make({ agentStatus: "working", prState: "merged" })),
	).toBe(true);
	expect(
		hasStateBeyondColumn(
			make({ agentStatus: "permission", prState: "merged" }),
		),
	).toBe(true);
	expect(hasStateBeyondColumn(make({ prState: "merged" }))).toBe(false);
});
