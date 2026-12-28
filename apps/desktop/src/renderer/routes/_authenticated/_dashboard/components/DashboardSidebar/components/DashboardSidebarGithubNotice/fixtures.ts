import type { DashboardSidebarGithubHold } from "../../types";

export const UNREACHABLE = {
	machineId: "studio-mac",
	hostName: "Mac Studio",
	isLocalHost: true,
	reason: "unreachable",
	since: Date.parse("2026-12-28T03:01:00Z"),
	until: Date.parse("2026-12-28T03:03:00Z"),
	unreachableAttempts: 2,
	detail: "gh did not answer before its timeout",
} satisfies DashboardSidebarGithubHold;
