import { describe, expect, test } from "bun:test";
import type { CloudPullRequestStatus } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudPullRequests";
import {
	type BuildCloudAccessibleWorkspacesParams,
	buildCloudAccessibleWorkspaces,
	type CloudAccessibleWorkspaceInput,
} from "./buildCloudAccessibleWorkspaces";

const ME = "user-me";
const TEAMMATE = "user-teammate";
const AT = new Date("2026-10-20T10:00:00Z");

function workspace(
	overrides: Partial<CloudAccessibleWorkspaceInput> = {},
): CloudAccessibleWorkspaceInput {
	return {
		id: "ws-1",
		name: "Fix login",
		branch: "fix-login",
		status: "awake",
		failureReason: null,
		agentStatus: null,
		agentStatusAt: null,
		createdBy: { userId: ME, name: "Me", image: null },
		createdAt: AT,
		updatedAt: AT,
		deletedAt: null,
		...overrides,
	};
}

function pullRequest(
	overrides: Partial<CloudPullRequestStatus> = {},
): CloudPullRequestStatus {
	return {
		url: "https://github.com/acme/app/pull/7",
		number: 7,
		title: "Fix login",
		state: "open",
		isDraft: false,
		reviewDecision: null,
		checksStatus: "pending",
		checks: [{ name: "ci", status: "pending", url: null }],
		mergedAt: null,
		...overrides,
	};
}

function build(overrides: Partial<BuildCloudAccessibleWorkspacesParams> = {}) {
	return buildCloudAccessibleWorkspaces({
		cloudWorkspaces: [workspace()],
		userId: ME,
		projects: [
			{
				id: "project-app",
				name: "App",
				iconUrl: "https://icons/app.png",
				githubOwner: "acme",
				githubRepoName: "app",
			},
		],
		repoFullNameById: new Map([["ws-1", "acme/app"]]),
		pullRequestsById: new Map(),
		sidebarEntries: {},
		workspaceSeenAt: {},
		manualUnread: {},
		unknownRepoProjectName: "Cloud",
		cloudHostName: "Cloud",
		...overrides,
	});
}

describe("buildCloudAccessibleWorkspaces", () => {
	test("files a row under the project that has its repo", () => {
		const [row] = build();
		expect(row?.projectId).toBe("project-app");
		expect(row?.projectName).toBe("App");
		expect(row?.projectIconUrl).toBe("https://icons/app.png");
		expect(row?.hostType).toBe("cloud");
		expect(row?.hostId).toBe("ws-1");
		expect(row?.isCreatedByCurrentUser).toBe(true);
	});

	test("a repo no host serves gets the sidebar's stand-in project", () => {
		const [row] = build({
			repoFullNameById: new Map([["ws-1", "acme/other"]]),
		});
		expect(row?.projectId).not.toBe("project-app");
		expect(row?.projectName).toBe("other");
	});

	test("the first PR drives the row, with draft folded into its state", () => {
		const [row] = build({
			pullRequestsById: new Map([
				["ws-1", [pullRequest({ isDraft: true }), pullRequest({ number: 8 })]],
			]),
		});
		expect(row?.pr).toMatchObject({
			prNumber: 7,
			state: "draft",
			reviewDecision: "pending",
			mergedAt: null,
		});
		expect(row?.pr?.checks).toEqual([{ name: "ci", status: "pending" }]);
	});

	test("sandbox state rides on the row; an archived box is a restorable archive", () => {
		const [asleep] = build({
			cloudWorkspaces: [workspace({ status: "asleep" })],
		});
		expect(asleep?.sandbox?.status).toBe("asleep");
		expect(asleep?.archivedAt).toBeNull();

		const deletedAt = new Date("2026-10-21T00:00:00Z");
		const [archived] = build({
			cloudWorkspaces: [workspace({ status: "archived", deletedAt })],
			pullRequestsById: new Map([
				["ws-1", [pullRequest({ state: "merged", mergedAt: deletedAt })]],
			]),
		});
		expect(archived?.sandbox?.status).toBe("archived");
		expect(archived?.archivedAt).toBe(deletedAt.getTime());
		expect(archived?.archiveReason).toBe("user");
	});

	test("a teammate's row is in the sidebar only once opted in", () => {
		const theirs = workspace({
			createdBy: { userId: TEAMMATE, name: "Them", image: null },
		});
		const [out] = build({ cloudWorkspaces: [theirs] });
		expect(out?.isInSidebar).toBe(false);
		expect(out?.isCreatedByCurrentUser).toBe(false);

		const [pinned] = build({
			cloudWorkspaces: [theirs],
			sidebarEntries: { "ws-1": { inSidebar: true } },
		});
		expect(pinned?.isInSidebar).toBe(true);
	});
});
