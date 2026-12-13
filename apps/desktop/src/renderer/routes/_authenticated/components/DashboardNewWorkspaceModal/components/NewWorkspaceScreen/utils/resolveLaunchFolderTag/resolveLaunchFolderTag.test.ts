import { expect, test } from "bun:test";
import { buildSidebarFolderKey } from "@superset/shared/workspace-tag-folders";
import { SESSIONS_TAG_SCOPE } from "@superset/shared/workspace-tags";
import { resolveLaunchFolderTag } from "./resolveLaunchFolderTag";

const PROJECT = "11111111-1111-4111-8111-111111111111";
const OTHER_PROJECT = "22222222-2222-4222-8222-222222222222";
const projectFolder = buildSidebarFolderKey(PROJECT, "billing");
const sessionsFolder = buildSidebarFolderKey(SESSIONS_TAG_SCOPE, "billing");

test("a project folder files the launch while its project is picked", () => {
	expect(
		resolveLaunchFolderTag({
			folderId: projectFolder,
			projectId: PROJECT,
			isSession: false,
		}),
	).toBe("billing");
});

test("a project folder is dropped when another project is picked", () => {
	expect(
		resolveLaunchFolderTag({
			folderId: projectFolder,
			projectId: OTHER_PROJECT,
			isSession: false,
		}),
	).toBeNull();
});

test("a project folder is dropped when the launch becomes a session", () => {
	expect(
		resolveLaunchFolderTag({
			folderId: projectFolder,
			projectId: PROJECT,
			isSession: true,
		}),
	).toBeNull();
});

test("a Sessions folder files a session, and no project launch", () => {
	expect(
		resolveLaunchFolderTag({
			folderId: sessionsFolder,
			projectId: null,
			isSession: true,
		}),
	).toBe("billing");
	expect(
		resolveLaunchFolderTag({
			folderId: sessionsFolder,
			projectId: null,
			isSession: false,
		}),
	).toBeNull();
});

test("a legacy section id carries no tag", () => {
	expect(
		resolveLaunchFolderTag({
			folderId: "33333333-3333-4333-8333-333333333333",
			projectId: PROJECT,
			isSession: false,
		}),
	).toBeNull();
});
