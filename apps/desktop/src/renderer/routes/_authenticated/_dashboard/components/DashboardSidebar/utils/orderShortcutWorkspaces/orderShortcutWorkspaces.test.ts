import { expect, test } from "bun:test";
import type {
	DashboardSidebarProject,
	DashboardSidebarWorkspace,
} from "../../types";
import { orderShortcutWorkspaces } from "./orderShortcutWorkspaces";

const workspace = (id: string) => ({ id }) as DashboardSidebarWorkspace;
const project = (id: string, workspaceIds: string[]) =>
	({
		id,
		children: workspaceIds.map((workspaceId) => ({
			type: "workspace",
			workspace: workspace(workspaceId),
		})),
	}) as DashboardSidebarProject;

test("counts the custom lanes first, then the projects, then the sessions", () => {
	const ordered = orderShortcutWorkspaces({
		customLanes: [
			{
				id: "lane",
				name: "Lane",
				isCollapsed: false,
				items: [
					{ type: "workspace", workspace: workspace("filed") },
					{ type: "project", project: project("in-lane", ["a", "b"]) },
				],
			},
		],
		unfiledProjects: [project("home", ["c"])],
		unfiledSessions: [workspace("session")],
	});
	expect(ordered.map((item) => item.id)).toEqual([
		"filed",
		"a",
		"b",
		"c",
		"session",
	]);
});

test("is the project order then the sessions when there is no custom lane", () => {
	const ordered = orderShortcutWorkspaces({
		customLanes: [],
		unfiledProjects: [project("one", ["a"]), project("two", ["b"])],
		unfiledSessions: [workspace("session")],
	});
	expect(ordered.map((item) => item.id)).toEqual(["a", "b", "session"]);
});
