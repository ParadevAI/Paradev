import type { CaptureResult } from "posthog-js";

export const TAB_SHORTCUT_EVENT = "workspace_tab_shortcut_used";
const start = Date.parse("2026-12-30T00:00:00Z");
const end = Date.parse("2027-01-13T00:00:00Z");

export function isTabShortcutStudyActive(now: number) {
	return now >= start && now < end;
}

const allowedProperties = new Set([
	"token",
	"distinct_id",
	"app_name",
	"app_version",
	"platform",
	"surface",
	"action",
	"focused_pane",
	"is_default",
]);

export function minimizeTabShortcut(event: CaptureResult | null) {
	if (event?.event !== TAB_SHORTCUT_EVENT) return event;
	const { $set, $set_once, $unset, ...capture } = event;
	capture.properties = Object.fromEntries(
		Object.entries(event.properties).filter(([key]) =>
			allowedProperties.has(key),
		),
	);
	return capture;
}
