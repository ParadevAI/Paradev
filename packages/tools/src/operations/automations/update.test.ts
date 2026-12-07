import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { automationsUpdate } from "./update";

const ID = "00000000-0000-4000-8000-000000000001";

function context(calls: string[]): ToolContext {
	return {
		organizationId: "org",
		api: {
			automation: {
				setEnabled: {
					mutate: async (input: unknown) => {
						calls.push(`setEnabled ${JSON.stringify(input)}`);
					},
				},
				update: {
					mutate: async (input: unknown) => {
						calls.push(`update ${JSON.stringify(input)}`);
						return { name: "Nightly" };
					},
				},
			},
		},
	} as unknown as ToolContext;
}

describe("automations_update", () => {
	it("pauses before applying the other fields", async () => {
		const calls: string[] = [];
		await automationsUpdate.run(
			automationsUpdate.input.parse({ id: ID, enabled: false, name: "N" }),
			context(calls),
		);
		expect(calls).toEqual([
			`setEnabled {"id":"${ID}","enabled":false}`,
			`update {"id":"${ID}","name":"N"}`,
		]);
	});

	it("refuses an rrule beside a trigger set before it changes anything", async () => {
		const calls: string[] = [];
		await expect(
			automationsUpdate.run(
				automationsUpdate.input.parse({
					id: ID,
					enabled: true,
					rrule: "FREQ=DAILY",
					triggers: [],
				}),
				context(calls),
			),
		).rejects.toThrow("not both");
		expect(calls).toEqual([]);
	});
});
