import { describe, expect, test } from "bun:test";
import type {
	DashboardSidebarProject,
	DashboardSidebarWorkspace,
} from "../../types";
import { resolveCustomLanes } from "./resolveCustomLanes";

const project = (id: string) => ({ id }) as DashboardSidebarProject;
const workspace = (id: string) => ({ id }) as DashboardSidebarWorkspace;

describe("resolveCustomLanes", () => {
	test("keeps the stored order and skips keys with no row", () => {
		const [lane] = resolveCustomLanes({
			lanes: [
				{
					id: "lane",
					name: "Work",
					isCollapsed: false,
					itemKeys: [
						"workspace:w1",
						"project:gone",
						"project:p1",
						"workspace:hidden",
						"other:x",
					],
				},
			],
			projectsById: new Map([["p1", project("p1")]]),
			workspacesById: new Map([
				["w1", workspace("w1")],
				["hidden", workspace("hidden")],
			]),
			isWorkspaceShown: ({ id }) => id !== "hidden",
		});
		expect(
			lane?.items.map((item) =>
				item.type === "project" ? item.project.id : item.workspace.id,
			),
		).toEqual(["w1", "p1"]);
	});
});
