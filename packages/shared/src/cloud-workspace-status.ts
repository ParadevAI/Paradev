import { z } from "zod";

export const storedCloudWorkspaceStatusValues = [
	"provisioning",
	"failed",
	"awake",
	"asleep",
	"archived",
] as const;
export type StoredCloudWorkspaceStatus =
	(typeof storedCloudWorkspaceStatusValues)[number];

/**
 * What clients read: `ready` and `deleted` are the old names of `awake` and
 * `archived`, still sent to builds below the legacy floors
 * (`client-status.ts` in packages/trpc). The database never stores them.
 */
export const cloudWorkspaceStatusValues = [
	...storedCloudWorkspaceStatusValues,
	"ready",
	"deleted",
] as const;
export const cloudWorkspaceStatusEnum = z.enum(cloudWorkspaceStatusValues);
export type CloudWorkspaceStatus = z.infer<typeof cloudWorkspaceStatusEnum>;

export const CLOUD_WORKSPACE_FALLBACK_NAME = "Cloud workspace";

export const cloudWorkspaceBootEndReasonValues = [
	"idle",
	"user",
	"usage_limit",
	"archived",
	"restarted",
	"failed",
	"released",
	"crashed",
	"session_limit",
	"unknown",
] as const;
export const cloudWorkspaceBootEndReasonEnum = z.enum(
	cloudWorkspaceBootEndReasonValues,
);
export type CloudWorkspaceBootEndReason = z.infer<
	typeof cloudWorkspaceBootEndReasonEnum
>;

export const cloudWorkspaceFailureReasonValues = [
	"usage_limit",
	"needs_paid_plan",
	"host_not_ready",
	"create_failed",
	"sandbox_gone",
	"snapshot_expired",
] as const;
export const cloudWorkspaceFailureReasonEnum = z.enum(
	cloudWorkspaceFailureReasonValues,
);
export type CloudWorkspaceFailureReason = z.infer<
	typeof cloudWorkspaceFailureReasonEnum
>;

/** Failed because its saved box or snapshot is gone: it can never start again. */
export function isFilesGoneCloudWorkspace(row: {
	status: string;
	failureReason: string | null;
}): boolean {
	return (
		row.status === "failed" &&
		(row.failureReason === "snapshot_expired" ||
			row.failureReason === "sandbox_gone")
	);
}

/**
 * Clients still accept the old API names: new code can run under an old
 * version number (a mobile OTA update, a dev build).
 * TODO(SUPER-3018): drop the old names with the legacy status mapper.
 */
export function isAwakeCloudWorkspaceStatus(
	status: string | null | undefined,
): boolean {
	return status === "awake" || status === "ready";
}

export function isArchivedCloudWorkspaceStatus(
	status: string | null | undefined,
): boolean {
	return status === "archived" || status === "deleted";
}

/** Provisioned, and not failed or archived: awake or asleep, it can be used and opened. */
export function isLiveCloudWorkspaceStatus(status: string): boolean {
	return isAwakeCloudWorkspaceStatus(status) || status === "asleep";
}
