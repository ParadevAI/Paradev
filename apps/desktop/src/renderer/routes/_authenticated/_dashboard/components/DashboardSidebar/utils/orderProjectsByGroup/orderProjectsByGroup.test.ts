import { describe, expect, it } from "bun:test";
import type { DashboardSidebarProject } from "../../types";
import { orderProjectsByGroup } from "./orderProjectsByGroup";

const project = (id: string, groupId: string | null) =>
	({ id, groupId }) as DashboardSidebarProject;

describe("orderProjectsByGroup", () => {
	it("lists each section's projects in section order, then the ungrouped ones", () => {
		const ordered = orderProjectsByGroup(
			[
				project("a", null),
				project("b", "g2"),
				project("c", "g1"),
				project("d", "g2"),
			],
			[{ id: "g1" }, { id: "g2" }],
		);
		expect(ordered.map((item) => item.id)).toEqual(["c", "b", "d", "a"]);
	});

	it("treats a project of a removed section as ungrouped", () => {
		const ordered = orderProjectsByGroup(
			[project("a", "gone"), project("b", "g1")],
			[{ id: "g1" }],
		);
		expect(ordered.map((item) => [item.id, item.groupId])).toEqual([
			["b", "g1"],
			["a", null],
		]);
	});
});
