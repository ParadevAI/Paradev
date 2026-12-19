import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { tasksList } from "./list";

describe("tasks_list", () => {
	test("expands date-only due bounds and passes sorting to Paradev tasks", async () => {
		let query: unknown;
		const ctx = {
			organizationId: "org-1",
			api: {
				task: {
					list: {
						query: async (input: unknown) => {
							query = input;
							return [];
						},
					},
				},
			},
		} as unknown as ToolContext;
		await tasksList.run(
			tasksList.input.parse({
				tracker: "superset",
				dueDateFrom: "2026-07-10",
				sortBy: "dueDate",
				sortOrder: "asc",
			}),
			ctx,
		);
		expect(query).toMatchObject({
			dueDateFrom: "2026-07-10T00:00:00Z",
			sortBy: "dueDate",
			sortOrder: "asc",
		});
	});
});
