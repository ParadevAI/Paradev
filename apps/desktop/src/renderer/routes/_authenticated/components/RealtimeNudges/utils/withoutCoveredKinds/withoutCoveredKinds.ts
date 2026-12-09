import type { RealtimeNudgeKind } from "@superset/shared/realtime";

// `cloud_workspaces` invalidates the whole cloudWorkspace router, pullRequests included.
export function withoutCoveredKinds(
	kinds: readonly RealtimeNudgeKind[],
): readonly RealtimeNudgeKind[] {
	if (!kinds.includes("cloud_workspaces")) return kinds;
	return kinds.filter((kind) => kind !== "pull_requests");
}
