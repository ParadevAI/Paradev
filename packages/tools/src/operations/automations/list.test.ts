import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { automationsList } from "./list";

const rows = [
	{ id: "a", group: "Triage" },
	{ id: "b", group: null },
	{ id: "c", group: "triage" },
];

function context(seen: unknown[]): ToolContext {
	return {
		api: {
			automation: {
				list: {
					query: async (input: unknown) => {
						seen.push(input);
						return rows;
					},
				},
			},
		},
	} as unknown as ToolContext;
}

describe("automations_list", () => {
	it("keeps only the rows in the requested group, in any case", async () => {
		const seen: unknown[] = [];
		const result = await automationsList.run(
			automationsList.input.parse({ group: " TRIAGE ", archived: null }),
			context(seen),
		);
		expect(result.map((row) => row.id)).toEqual(["a", "c"]);
		expect(seen).toEqual([{}]);
	});

	it("asks the API for the prompt and triggers only when included", async () => {
		const seen: unknown[] = [];
		await automationsList.run(automationsList.input.parse({}), context(seen));
		await automationsList.run(
			automationsList.input.parse({ include: ["prompt", "triggers"] }),
			context(seen),
		);
		expect(seen).toEqual([{}, { include: ["prompt", "triggers"] }]);
	});

	it("rejects an unknown include", () => {
		expect(
			automationsList.input.safeParse({ include: ["secrets"] }).success,
		).toBe(false);
	});
});
