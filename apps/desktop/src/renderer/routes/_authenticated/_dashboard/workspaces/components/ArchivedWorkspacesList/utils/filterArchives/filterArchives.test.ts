import { expect, test } from "bun:test";
import type { AccessibleV2Workspace } from "../../../../hooks/useAccessibleWorkspaces";
import {
	ALL_ARCHIVES,
	archiveResultsState,
	filterArchives,
} from "./filterArchives";

const now = Date.UTC(2026, 11, 25);
const hour = 60 * 60 * 1000;
const review: AccessibleV2Workspace = {
	id: "first",
	name: "PR #11495 review",
	branch: "review-1",
	type: "worktree",
	createdAt: new Date(now - 100 * hour),
	createdByUserId: "lee",
	createdByName: "Lee",
	createdByImage: null,
	isCreatedByCurrentUser: false,
	projectId: "project",
	projectName: "Paradev",
	projectIconUrl: null,
	hostId: "first",
	hostName: "Cloud",
	hostIsOnline: true,
	hostType: "cloud",
	isInSidebar: false,
	pr: null,
	agentStatus: "idle",
	lastAgentEventAt: null,
	diffStats: null,
	sandboxStatus: null,
	seenMarks: { terminals: [], reportedAt: null },
	archivedAt: now - hour,
	archiveReason: "user",
};

test("combines creator, archive time, host and branch search", () => {
	const rows = [
		{ ...review, createdByUserId: "avi" },
		{ ...review, archivedAt: now - hour - 1 },
		{ ...review, hostType: "local-device" as const },
		{ ...review, branch: "review-2" },
		review,
	];
	expect(
		filterArchives(
			rows,
			{ creator: "lee", host: "cloud", period: "hour" },
			"REVIEW-1",
			now,
		),
	).toEqual([review]);
});

test("keeps same-name workspaces separate and orders them by archive time", () => {
	const later = { ...review, id: "second", archivedAt: now };
	expect(filterArchives([review, later], ALL_ARCHIVES, "", now)).toEqual([
		later,
		review,
	]);
});

test("older archives exclude the exact 30-day boundary and missing dates", () => {
	const boundary = now - 30 * 24 * hour;
	const older = { ...review, archivedAt: boundary - 1 };
	expect(
		filterArchives(
			[
				older,
				{ ...review, archivedAt: boundary },
				{ ...review, archivedAt: null },
			],
			{ ...ALL_ARCHIVES, period: "older" },
			"",
			now,
		),
	).toEqual([older]);
});

test("a cloud failure leaves device-only empty results actionable", () => {
	for (const host of ["local-device", "remote-device"] as const) {
		expect(archiveResultsState(host, true, true, 0)).toEqual({
			showCloudError: false,
			showCount: true,
			showEmpty: true,
		});
	}
});

test("a missing cloud response cannot claim the archive is empty", () => {
	for (const host of ["cloud", "all"] as const) {
		expect(archiveResultsState(host, true, true, 0)).toEqual({
			showCloudError: true,
			showCount: false,
			showEmpty: false,
		});
		expect(archiveResultsState(host, true, true, 2)).toEqual({
			showCloudError: true,
			showCount: true,
			showEmpty: false,
		});
		expect(archiveResultsState(host, false, false, 0).showEmpty).toBe(false);
	}
});
