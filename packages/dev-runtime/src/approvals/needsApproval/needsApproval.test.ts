import { expect, test } from "bun:test";
import { DEFAULT_APPROVALS, needsApproval } from "./needsApproval.ts";

const call = {
	toolName: "delete_issue",
	app: "plugin-linear",
	approvals: DEFAULT_APPROVALS,
};

test("a destructive tool asks the owner", () => {
	expect(
		needsApproval({ ...call, annotations: { destructiveHint: true } }),
	).toBe("ask");
});

test("an app set to never ask asks nothing", () => {
	expect(
		needsApproval({
			...call,
			annotations: { destructiveHint: true },
			approvals: {
				default: "ask-destructive",
				apps: { "plugin-linear": "never-ask" },
			},
		}),
	).toBe("run");
});

test("read-only and non-destructive tools run", () => {
	expect(needsApproval({ ...call, annotations: { readOnlyHint: true } })).toBe(
		"run",
	);
	expect(
		needsApproval({ ...call, annotations: { destructiveHint: false } }),
	).toBe("run");
});

test("a tool with no annotations runs", () => {
	expect(needsApproval({ ...call, annotations: undefined })).toBe("run");
	expect(needsApproval({ ...call, annotations: {} })).toBe("run");
});
