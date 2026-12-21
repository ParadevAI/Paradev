import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
	type CloudWorkspaceFailureReason,
	isArchivedCloudWorkspaceStatus,
} from "@superset/shared/cloud-workspace-status";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import { deriveWorkspaceStatus } from "renderer/routes/_authenticated/_dashboard/utils/deriveWorkspaceStatus";
import type { PaneStatus } from "shared/tabs-types";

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

export function cloudRowDisplayState(
	row: Pick<
		CloudWorkspaceRow,
		"status" | "failureReason" | "agentStatus" | "agentStatusAt"
	>,
	{ seenAt = 0, isMarkedUnread = false } = {},
): CloudRowDisplayState {
	const status = sandboxStatus(row.status);
	return {
		sandbox: status && {
			status,
			label:
				status === "failed" && row.failureReason
					? FAILURE_LABELS[row.failureReason]
					: SANDBOX_LABELS[status],
		},
		agentStatus:
			deriveWorkspaceStatus({
				terminalStatuses: [],
				hasManualUnread: isMarkedUnread,
				report: {
					status: row.agentStatus,
					at: row.agentStatusAt?.getTime() ?? null,
				},
				seenAt,
			}).status ?? "idle",
	};
}
