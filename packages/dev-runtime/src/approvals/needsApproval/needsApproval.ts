import type { ToolAnnotations } from "@earendil-works/pi-mcp";

/** "ask-destructive" asks the owner before a tool marked destructiveHint runs. */
export type ApprovalMode = "ask-destructive" | "never-ask";

/** `apps` is keyed by the app's name, as in TurnApp. */
export interface Approvals {
	default: ApprovalMode;
	apps: Record<string, ApprovalMode>;
}

export const DEFAULT_APPROVALS: Approvals = {
	default: "ask-destructive",
	apps: {},
};

export type ApprovalDecision = "ask" | "run";

export function needsApproval(input: {
	toolName: string;
	app: string;
	annotations: ToolAnnotations | null | undefined;
	approvals: Approvals;
}): ApprovalDecision {
	const mode = input.approvals.apps[input.app] ?? input.approvals.default;
	if (mode === "never-ask") return "run";
	return input.annotations?.destructiveHint === true ? "ask" : "run";
}
