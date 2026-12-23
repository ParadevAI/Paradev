import type { DesktopNotice } from "@superset/shared/desktop-notices";

// Reserved desktop_notices.id. The row's markdown is the fallback for older clients.
export const CLOUD_ANNOUNCEMENT_ID = "e1b723f3-25c7-4482-8dc3-65cab59cda31";

export function isCloudAnnouncement(notice: DesktopNotice) {
	return (
		notice.id === CLOUD_ANNOUNCEMENT_ID &&
		notice.severity === "info" &&
		notice.dismissible &&
		notice.trigger !== "pre-update" &&
		!notice.cta
	);
}
