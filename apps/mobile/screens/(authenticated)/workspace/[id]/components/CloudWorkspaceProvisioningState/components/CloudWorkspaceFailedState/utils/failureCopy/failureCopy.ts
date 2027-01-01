import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CloudWorkspaceFailureReason } from "@superset/shared/cloud-workspace-status";

const REASON: Partial<Record<CloudWorkspaceFailureReason, MessageDescriptor>> =
	{
		usage_limit: msg({ message: "Cloud usage is used up for this period." }),
		needs_paid_plan: msg({
			message: "Cloud workspaces are not included in your plan.",
		}),
		host_not_ready: msg({
			message: "The machine started, but the workspace did not answer in time.",
		}),
		create_failed: msg({ message: "The cloud machine could not be created." }),
	};

export function failureCopy(reason: CloudWorkspaceFailureReason | null): {
	reason: MessageDescriptor | null;
	billing: boolean;
} {
	return {
		reason: (reason && REASON[reason]) ?? null,
		billing: reason === "usage_limit" || reason === "needs_paid_plan",
	};
}
