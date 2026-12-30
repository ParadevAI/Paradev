import { expect, test } from "bun:test";
import type { HomeListItem } from "../../types";
import { NO_PROJECT_SECTION_ID } from "../buildHostSection";
import { ALL_PLACES_ID } from "../mergeProjectSections";
import {
	type ProjectGroupsOptions,
	projectGroupKey,
	withProjectGroups,
} from "./withProjectGroups";

type ProjectHeader = Extract<HomeListItem, { kind: "projectHeader" }>;

const project = (
	projectId: string,
	overrides: Partial<ProjectHeader> = {},
): ProjectHeader => ({
	kind: "projectHeader",
	machineId: "m1",
	projectId,
	name: projectId,
	count: 2,
	collapsed: false,
	attention: null,
	offline: false,
	...overrides,
});
const cloud = (id: string): HomeListItem => ({
	kind: "cloudRow",
	row: { id } as never,
});

const options = (
	overrides: Partial<ProjectGroupsOptions>,
): ProjectGroupsOptions => ({
	groups: [],
	groupByProject: {},
	ungroupedLabel: "Projects",
	hostAttention: () => null,
	cloudAttention: () => "permission",
	...overrides,
});

const outline = (items: HomeListItem[]) =>
	items.map((item) => {
		if (item.kind === "projectGroupHeader") {
			return `${item.groupId ? "section" : "label"}:${item.name}`;
		}
		if (item.kind === "projectGroupEmpty") return "empty";
		if (item.kind === "projectHeader") return `project:${item.projectId}`;
		if (item.kind === "cloudRow") return `row:${item.row.id}`;
		return item.kind;
	});

test("lists each section with its projects, then the projects in no section", () => {
	const items = withProjectGroups(
		[project("p1"), cloud("1"), project("p2"), cloud("2"), project("p3")],
		options({
			groups: [
				{ id: "work", name: "Work", isCollapsed: false },
				{ id: "later", name: "Later", isCollapsed: false },
			],
			groupByProject: { "project:p2": "work", "project:p3": "gone" },
		}),
	);
	expect(outline(items)).toEqual([
		"section:Work",
		"project:p2",
		"row:2",
		"section:Later",
		"empty",
		"label:Projects",
		"project:p1",
		"row:1",
		"project:p3",
	]);
	expect(items[1]).toMatchObject({ groupId: "work" });
	expect(items[6]).toMatchObject({ groupId: null });
});

test("a collapsed section hides its projects and keeps their count and attention", () => {
	const items = withProjectGroups(
		[project("p1"), cloud("1"), project("p2")],
		options({
			groups: [{ id: "work", name: "Work", isCollapsed: true }],
			groupByProject: { "project:p1": "work", "project:p2": "work" },
		}),
	);
	expect(items).toEqual([
		{
			kind: "projectGroupHeader",
			groupId: "work",
			name: "Work",
			collapsed: true,
			count: 4,
			attention: "permission",
		},
	]);
});

test("leaves a list with no sections or no projects as it is", () => {
	const projects = [project("p1"), cloud("1")];
	expect(withProjectGroups(projects, options({}))).toEqual(projects);
	const flat = [cloud("1")];
	const groups = [{ id: "work", name: "Work", isCollapsed: false }];
	expect(withProjectGroups(flat, options({ groups }))).toEqual(flat);
});

test("files a project under one key in every scope", () => {
	const repo = "acme/app";
	expect(projectGroupKey(project("p1", { repo }))).toBe("repo:acme/app");
	expect(
		projectGroupKey(project("r1", { machineId: "cloud", cloud: true, repo })),
	).toBe("repo:acme/app");
	expect(
		projectGroupKey(project("repo:acme/app", { machineId: ALL_PLACES_ID })),
	).toBe("repo:acme/app");
	expect(projectGroupKey(project(NO_PROJECT_SECTION_ID))).toBeNull();
});
