import { describe, expect, test } from "bun:test";
import type { DesktopNotice } from "@superset/shared/desktop-notices";
import {
	CLOUD_ANNOUNCEMENT_ID,
	isCloudAnnouncement,
} from "./cloudAnnouncementNotice";

const notice: DesktopNotice = {
	id: CLOUD_ANNOUNCEMENT_ID,
	severity: "info",
	trigger: "immediate",
	body: "### Introducing Paradev Cloud",
	dismissible: true,
};

describe("isCloudAnnouncement", () => {
	test("recognizes both announcement triggers regardless of fallback copy", () => {
		expect(isCloudAnnouncement(notice)).toBe(true);
		expect(
			isCloudAnnouncement({
				...notice,
				trigger: "post-update",
				body: "Paradev Cloud",
			}),
		).toBe(true);
	});

	test("does not replace another notice with the same copy", () => {
		expect(isCloudAnnouncement({ ...notice, id: "another-notice" })).toBe(
			false,
		);
	});

	test("preserves warnings, update flows and explicit server actions", () => {
		expect(isCloudAnnouncement({ ...notice, severity: "warning" })).toBe(false);
		expect(isCloudAnnouncement({ ...notice, severity: "blocking" })).toBe(
			false,
		);
		expect(isCloudAnnouncement({ ...notice, trigger: "pre-update" })).toBe(
			false,
		);
		expect(isCloudAnnouncement({ ...notice, dismissible: false })).toBe(false);
		expect(
			isCloudAnnouncement({
				...notice,
				cta: { action: "install-update", label: "Update" },
			}),
		).toBe(false);
	});
});
