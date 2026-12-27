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
						return { enabled: false };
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
	it("pauses only after the other fields are saved", async () => {
		const calls: string[] = [];
		const result = await automationsUpdate.run(
			automationsUpdate.input.parse({ id: ID, enabled: false, name: "N" }),
			context(calls),
		);
		expect(calls).toEqual([
			`update {"id":"${ID}","name":"N"}`,
			`setEnabled {"id":"${ID}","enabled":false}`,
		]);
		expect(result as unknown).toEqual({ name: "Nightly", enabled: false });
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

it("keeps an explicit model reset distinct from an omitted model", async () => {
	const calls: string[] = [];
	await automationsUpdate.run(
		automationsUpdate.input.parse({ id: ID, model: null }),
		context(calls),
	);
	expect(calls).toEqual([`update {"id":"${ID}","model":null}`]);
});
