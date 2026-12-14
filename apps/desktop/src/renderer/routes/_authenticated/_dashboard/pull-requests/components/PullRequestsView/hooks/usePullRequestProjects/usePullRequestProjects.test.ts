import { expect, test } from "bun:test";
import { groupProjectTargetsByHost } from "renderer/routes/_authenticated/_dashboard/hooks/useProjectQueryTargets";
import {
	loadRepositories,
	resolvePullRequestProjects,
} from "./usePullRequestProjects";

const projects = [
	{
		id: "api",
		projectKey: "api",
		name: "API",
		repoName: "api",
		repoOwner: "Old",
		repoUrl: null,
		icon: null,
		color: null,
		createdAt: 1,
		updatedAt: 1,
		hostIds: ["local"],
		hostReachable: true,
	},
];
const targets = [
	{
		projectId: "api",
		projectName: "API",
		hostId: "local",
		hostUrl: "http://localhost:3201",
	},
];

test("a repointed remote changes the organization, repository label and PR cache key together", () => {
	const remotes = [{ projectId: "api", owner: "New", name: "server" }];
	const before = resolvePullRequestProjects(projects, targets, [], [], "Old");
	const after = resolvePullRequestProjects(
		projects,
		targets,
		remotes,
		["api"],
		"New",
	);
	expect(after.organizations).toEqual(["New"]);
	expect(after.repoSlugByProjectId.get("api")).toBe("New/server");
	expect(after.projectTargets.map((t) => t.projectId)).toEqual(["api"]);
	expect(after.ownersResolved).toBe(true);
	expect(groupProjectTargetsByHost(after.projectTargets)[0]?.key).not.toBe(
		groupProjectTargetsByHost(before.projectTargets)[0]?.key,
	);
	expect(
		resolvePullRequestProjects(projects, targets, remotes, [], "Old")
			.projectTargets,
	).toEqual([]);
});

test("an older host falls back to saved owners without authorizing filter removal", async () => {
	const repos = await loadRepositories(["api"], async () => {
		throw new Error(
			'No procedure found on path "workspaceCreation.getProjectRepositories"',
		);
	});
	expect(repos).toBeNull();
	const scope = resolvePullRequestProjects(
		projects,
		targets,
		repos ?? [],
		[],
		"Old",
	);
	expect(scope.organizations).toEqual(["Old"]);
	expect(scope.ownersResolved).toBe(false);
});

test("an unresolved remote cannot confirm removal of a saved owner", () => {
	const scope = resolvePullRequestProjects(
		projects,
		targets,
		[{ projectId: "api", owner: null, name: null }],
		[],
		"Old",
	);
	expect(scope.projectTargets).toEqual([]);
	expect(scope.ownersResolved).toBe(false);
});
