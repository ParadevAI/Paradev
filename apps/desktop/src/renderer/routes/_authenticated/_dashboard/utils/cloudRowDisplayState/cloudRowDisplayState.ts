import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
	type CloudWorkspaceFailureReason,
	isArchivedCloudWorkspaceStatus,
} from "@superset/shared/cloud-workspace-status";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import { type PaneStatus, pickHigherStatus } from "shared/tabs-types";

export interface CloudSandboxState {
	status: "provisioning" | "failed" | "asleep" | "archived";
	label: MessageDescriptor;
}

interface CloudRowDisplayState {
	sandbox: CloudSandboxState | null;
	agentStatus: PaneStatus;
}

const FILES_GONE = msg({
	message: "This workspace's files could not be kept, so it can't start again.",
});

const FAILURE_LABELS: Record<CloudWorkspaceFailureReason, MessageDescriptor> = {
	usage_limit: msg({ message: "The organization reached its usage limit." }),
	needs_paid_plan: msg({
		message:
			"Cloud workspaces need a paid plan. Upgrade in Settings, Billing to start one.",
	}),
	host_not_ready: msg({ message: "The workspace did not become ready." }),
	create_failed: msg({ message: "The workspace could not be created." }),
	queue_failed: msg({
		message: "The workspace could not be queued to start.",
	}),
	sandbox_gone: FILES_GONE,
	snapshot_expired: FILES_GONE,
};

const SANDBOX_LABELS = {
	provisioning: msg({ message: "Creating the sandbox" }),
	failed: msg({ message: "Sandbox stopped responding" }),
	asleep: msg({ message: "Cloud workspace: asleep" }),
	archived: msg({ message: "Archived" }),
} satisfies Record<CloudSandboxState["status"], MessageDescriptor>;

function sandboxStatus(
	status: CloudWorkspaceRow["status"],
): CloudSandboxState["status"] | null {
	if (status === "provisioning" || status === "failed" || status === "asleep")
		return status;
	return isArchivedCloudWorkspaceStatus(status) ? "archived" : null;
}

/**
 * `review` stays until the user has seen the reported time, as a host
 * terminal's Stop does; a manual unread mark reads as `review` too.
 */
export function cloudRowDisplayState(
	row: Pick<
		CloudWorkspaceRow,
		"status" | "failureReason" | "agentStatus" | "agentStatusAt"
	>,
	{ seenAt = 0, isMarkedUnread = false } = {},
): CloudRowDisplayState {
	const status = sandboxStatus(row.status);
	const reportedAt = row.agentStatusAt?.getTime() ?? null;
	const isSeen =
		row.agentStatus === "review" && reportedAt !== null && seenAt >= reportedAt;
	return {
		sandbox: status && {
			status,
			label:
				status === "failed" && row.failureReason
					? FAILURE_LABELS[row.failureReason]
					: SANDBOX_LABELS[status],
		},
		agentStatus: pickHigherStatus(
			isSeen ? "idle" : (row.agentStatus ?? "idle"),
			isMarkedUnread ? "review" : "idle",
		),
	};
}
