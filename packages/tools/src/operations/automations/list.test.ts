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
});
