import { isRestorablePageCounts } from "../isRestorablePageCounts";

const PERSIST_KEY_PREFIXES = new Set([
	"tasks",
	"pull-request-detail",
	"issue-detail",
	"dashboard-sidebar",
]);

/**
 * The host roster lets the sidebar fan out to remote hosts on a cold or
 * offline boot before the cloud answers, and the cloud workspace list and gate
 * origin let the Cloud section and an open cloud workspace draw before it does.
 */
const PERSIST_TRPC_PATHS = new Set([
	"host.roster",
	"cloudWorkspace.list",
	"cloudWorkspace.gateOrigin",
]);

/**
 * The queries a cold or offline boot draws from disk. Auth, ephemeral host
 * state and opt-in views such as archived cloud workspaces stay in memory.
 */
export function isPersistedQuery({
	queryKey,
	meta,
	dataUpdatedAt,
	now,
	maxAgeMs,
}: {
	queryKey: readonly unknown[];
	meta: Record<string, unknown> | undefined;
	dataUpdatedAt: number;
	now: number;
	maxAgeMs: number;
}): boolean {
	if (meta?.persist === true) return true;
	const head = queryKey[0];
	if (typeof head === "string") return PERSIST_KEY_PREFIXES.has(head);
	if (!Array.isArray(head)) return false;
	const path = head.join(".");
	if (path === "page.counts") {
		return isRestorablePageCounts({ queryKey, dataUpdatedAt, now, maxAgeMs });
	}
	if (path === "cloudWorkspace.list") {
		const input = (queryKey[1] as { input?: { archived?: boolean } })?.input;
		return input?.archived !== true;
	}
	return PERSIST_TRPC_PATHS.has(path);
}
