import { describe, expect, test } from "bun:test";
import type { DashboardSidebarProject } from "../../types";
import { planProjectDrop } from "./planProjectDrop";

const projects = [
	{ id: "a", groupId: null },
	{ id: "b", groupId: "g1" },
] as DashboardSidebarProject[];

describe("planProjectDrop", () => {
	test("writes the new order and the section the project landed in", () => {
		expect(
			planProjectDrop(
				projects,
				["b", "a"],
				{ projectId: "a", groupId: "g1" },
				false,
			),
		).toEqual({ order: ["b", "a"], projectId: "a", groupId: "g1" });
	});

	test("changes nothing when the icon rail drop would change the section", () => {
		expect(
			planProjectDrop(
				projects,
				["b", "a"],
				{ projectId: "a", groupId: "g1" },
				true,
			),
		).toBeNull();
	});

	test("reorders inside a section on the icon rail", () => {
		expect(
			planProjectDrop(
				projects,
				["b", "a"],
				{ projectId: "a", groupId: null },
				true,
			),
		).toEqual({ order: ["b", "a"], projectId: "a", groupId: null });
	});
});
