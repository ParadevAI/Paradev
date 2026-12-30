import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { CloudSandboxState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import type {
	AccessibleV2Workspace,
	WorkspacePrState,
} from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";

export type BoardColumnKey =
	| "idle"
	| "working"
	| "attention"
	| "finished"
	| "review"
	| "archived"
	| "merged"
	| "deleted";

/** Fixed Linear-style workflow order — never user-reorderable. */
export const BOARD_COLUMN_ORDER: BoardColumnKey[] = [
	"idle",
	"working",
	"attention",
	"finished",
	"review",
	"archived",
	"merged",
	"deleted",
];

export const LIVE_BOARD_COLUMNS: BoardColumnKey[] = BOARD_COLUMN_ORDER.filter(
	(column) => column !== "archived" && column !== "deleted",
);

export const BOARD_COLUMN_LABELS: Record<BoardColumnKey, MessageDescriptor> = {
	idle: msg({ message: "Idle" }),
	working: msg({
		message: "Working",
	}),
	attention: msg({
		message: "Needs attention",
	}),
	finished: msg({
		message: "Finished · unread",
	}),
	review: msg({
		message: "In review",
	}),
	archived: msg({
		message: "Archived",
	}),
	merged: msg({
		message: "Merged",
	}),
	deleted: msg({
		message: "Deleted",
	}),
};

type BoardColumnInputs = Pick<
	AccessibleV2Workspace,
	"archivedAt" | "archiveReason" | "agentStatus" | "type"
> & {
	pr: { state: WorkspacePrState } | null;
	sandbox?: Pick<CloudSandboxState, "status"> | null;
};

/**
 * Column derivation, first match wins:
 *   1. archived "user"                   → Archived
 *   2. archived "deleted"                → Deleted
 *   3. archived "merged"                 → Merged
 *   4. live PR merged                    → Merged
 *   5. sandbox failed                    → Needs attention
 *   6. agent permission/failed           → Needs attention
 *   7. sandbox provisioning              → Working
 *   8. agent working                     → Working
 *   9. agent review on a main/worktree   → Finished · unread
 *  10. PR open/draft/queued              → In review
 *  11. otherwise                         → Idle
 *
 * A finished agent is unread until the row is opened, which is what makes
 * "Finished" clearable; the PR then files the row under "In review", which
 * waits on other people. Only session workspaces (automation and chat runs
 * with no project checkout) skip Finished: they arrive in volume, and
 * routing them there buries the real candidates.
 */
export function deriveBoardColumn(
	workspace: BoardColumnInputs,
): BoardColumnKey {
	if (workspace.archivedAt != null) {
		if (workspace.archiveReason === "user") return "archived";
		return workspace.archiveReason === "merged" ? "merged" : "deleted";
	}
	if (workspace.pr?.state === "merged") return "merged";
	if (
		workspace.sandbox?.status === "failed" ||
		workspace.agentStatus === "permission" ||
		workspace.agentStatus === "failed"
	) {
		return "attention";
	}
	if (
		workspace.sandbox?.status === "provisioning" ||
		workspace.agentStatus === "working"
	) {
		return "working";
	}
	if (workspace.agentStatus === "review" && workspace.type !== "session") {
		return "finished";
	}
	if (
		workspace.pr?.state === "open" ||
		workspace.pr?.state === "draft" ||
		workspace.pr?.state === "queued"
	) {
		return "review";
	}
	return "idle";
}
