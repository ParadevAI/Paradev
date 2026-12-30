import type {
	CloudWorkspaceStatus,
	StoredCloudWorkspaceStatus,
} from "@superset/db/schema";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import semver from "semver";
import type { ApiClientInfo } from "../../trpc";

/**
 * The first build of each client that reads `awake`, `asleep` and `archived`.
 * Older ones (desktop 1.31.0-2.0.9, CLI 2.0.9, mobile 1.2.2, SDK 0.0.1-alpha.12,
 * and the plugin skills they run) open a box only on `ready` and hide it on `deleted`.
 * TODO(SUPER-3018): remove once MINIMUM_DESKTOP_VERSION and MINIMUM_MOBILE_VERSION
 * reach these floors and `api_procedure_called` shows no CLI or SDK call below them.
 */
export const SLEEP_STATUS_CLIENT_FLOORS: Record<
	ApiClientInfo["product"],
	string
> = {
	desktop: "2.0.10",
	cli: "2.0.10",
	mobile: "1.2.3",
	sdk: "0.0.1-alpha.13",
};

function readsOnlyLegacyStatus(client: ApiClientInfo): boolean {
	const version = semver.valid(client.version);
	return (
		version !== null &&
		semver.lt(version, SLEEP_STATUS_CLIENT_FLOORS[client.product])
	);
}

/** A cloud workspace's status as `client` reads it; null is web or a pre-header build. */
export function cloudWorkspaceStatusFor(
	client: ApiClientInfo | null,
	status: StoredCloudWorkspaceStatus,
): CloudWorkspaceStatus {
	if (!client || !readsOnlyLegacyStatus(client)) return status;
	if (isLiveCloudWorkspaceStatus(status)) return "ready";
	if (status === "archived") return "deleted";
	return status;
}

export function withClientStatus<
	Row extends { status: StoredCloudWorkspaceStatus },
>(
	client: ApiClientInfo | null,
	row: Row,
): Omit<Row, "status"> & { status: CloudWorkspaceStatus } {
	return { ...row, status: cloudWorkspaceStatusFor(client, row.status) };
}

/** The stored statuses a status filter means, so a filter by an old name still matches. */
export function storedCloudWorkspaceStatuses(
	statuses: CloudWorkspaceStatus[],
): StoredCloudWorkspaceStatus[] {
	return statuses.flatMap((status) => {
		if (status === "ready") return ["awake", "asleep"] as const;
		if (status === "deleted") return ["archived"] as const;
		return [status];
	});
}
