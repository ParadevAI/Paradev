import { expect, test } from "bun:test";
import { buildSidebarFolderKey } from "@superset/shared/workspace-tag-folders";
import { SESSIONS_TAG_SCOPE } from "@superset/shared/workspace-tags";
import { resolveLaunchFolderId } from "./resolveLaunchFolderId";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT = "22222222-2222-4222-8222-222222222222";
const projectFolder = buildSidebarFolderKey(PROJECT, "billing");
const sessionsFolder = buildSidebarFolderKey(SESSIONS_TAG_SCOPE, "billing");
const cloudProjects = [
	{ id: PROJECT, githubOwner: "Acme", githubRepoName: "Api" },
	{ id: OTHER_PROJECT, githubOwner: "acme", githubRepoName: "web" },
];

test("a project folder files the launch while its project is picked", () => {
	expect(
		resolveLaunchFolderId({
			folderId: projectFolder,
			projectId: PROJECT,
			isSession: false,
			cloud: null,
		}),
	).toBe(projectFolder);
});

test("a project folder is dropped when another project is picked", () => {
	expect(
		resolveLaunchFolderId({
			folderId: projectFolder,
			projectId: OTHER_PROJECT,
			isSession: false,
			cloud: null,
		}),
	).toBeNull();
});

test("a project folder is dropped when the launch becomes a session", () => {
	expect(
		resolveLaunchFolderId({
			folderId: projectFolder,
			projectId: PROJECT,
			isSession: true,
			cloud: null,
		}),
	).toBeNull();
});

test("a Sessions folder files a session, and no project launch", () => {
	expect(
		resolveLaunchFolderId({
			folderId: sessionsFolder,
			projectId: null,
			isSession: true,
			cloud: null,
		}),
	).toBe(sessionsFolder);
	expect(
		resolveLaunchFolderId({
			folderId: sessionsFolder,
			projectId: null,
			isSession: false,
			cloud: null,
		}),
	).toBeNull();
});

test("a legacy section id names no folder", () => {
	expect(
		resolveLaunchFolderId({
			folderId: "33333333-3333-4333-8333-333333333333",
			projectId: PROJECT,
			isSession: false,
			cloud: null,
		}),
	).toBeNull();
});

test("a cloud launch follows the environment's repository, not the picked project", () => {
	expect(
		resolveLaunchFolderId({
			folderId: projectFolder,
			projectId: OTHER_PROJECT,
			isSession: false,
			cloud: {
				repository: { owner: "acme", name: "api" },
				projects: cloudProjects,
			},
		}),
	).toBe(projectFolder);
	expect(
		resolveLaunchFolderId({
			folderId: projectFolder,
			projectId: PROJECT,
			isSession: false,
			cloud: {
				repository: { owner: "acme", name: "web" },
				projects: cloudProjects,
			},
		}),
	).toBeNull();
});

test("a cloud launch never files into a Sessions folder", () => {
	expect(
		resolveLaunchFolderId({
			folderId: sessionsFolder,
			projectId: null,
			isSession: true,
			cloud: {
				repository: { owner: "acme", name: "api" },
				projects: cloudProjects,
			},
		}),
	).toBeNull();
});

test("a cloud launch with no environment yet names no folder", () => {
	expect(
		resolveLaunchFolderId({
			folderId: projectFolder,
			projectId: PROJECT,
			isSession: false,
			cloud: { repository: null, projects: cloudProjects },
		}),
	).toBeNull();
});
