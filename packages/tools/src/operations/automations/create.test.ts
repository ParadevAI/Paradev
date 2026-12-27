import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { automationsCreate } from "./create";

describe("automations_create", () => {
	it("refuses triggers for an integration the caller has not connected", async () => {
		let created = false;
		const ctx = {
			organizationId: "org",
			api: {
				integration: { connectionStatus: { query: async () => ({}) } },
				automation: {
					create: {
						mutate: async () => {
							created = true;
						},
					},
				},
			},
		} as unknown as ToolContext;
		const input = automationsCreate.input.parse({
			name: "Triage",
			prompt: "Triage new issues",
			agent: "claude",
			triggers: [
				{
					config: {
						kind: "linear",
						event: "issue.created",
						teams: { mode: "any" },
						projects: { mode: "any" },
						labels: { mode: "any" },
					},
				},
			],
		});
		await expect(automationsCreate.run(input, ctx)).rejects.toThrow(
			"you have not connected Linear",
		);
		expect(created).toBe(false);
	});
});

it("forwards the chosen model when creating an automation", async () => {
	const ctx = {
		organizationId: "org",
		api: {
			automation: { create: { mutate: async (input: unknown) => input } },
		},
	} as unknown as ToolContext;
	const input = automationsCreate.input.parse({
		name: "Triage",
		prompt: "Triage new issues",
		agent: "claude",
		model: "sonnet",
		rrule: "FREQ=DAILY",
	});
	expect(await automationsCreate.run(input, ctx)).toMatchObject({
		agent: "claude",
		model: "sonnet",
	});
});
