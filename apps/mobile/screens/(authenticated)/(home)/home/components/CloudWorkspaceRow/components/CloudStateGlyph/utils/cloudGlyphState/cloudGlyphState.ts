import { isAwakeCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";

export type CloudGlyphState = "awake" | "asleep" | "waking";

/** Desktop's CloudGlyph states. Null where the row's status mark already says it all. */
export function cloudGlyphState(
	status: string,
	waking: boolean,
): CloudGlyphState | null {
	if (status === "asleep") return waking ? "waking" : "asleep";
	if (isAwakeCloudWorkspaceStatus(status)) return "awake";
	return null;
}
