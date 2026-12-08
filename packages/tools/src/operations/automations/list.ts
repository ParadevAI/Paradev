import { normalizeAutomationGroup } from "@superset/shared/automation-group";
import { z } from "zod";
import { defineOperation } from "../../operation";

export const automationsList = defineOperation({
	name: "automations_list",
	cli: ["automations", "list"],
	title: "List automations",
	description:
		"List automations (agent runs on a schedule or on events) the calling user owns in the active organization. Returns a summary shape — call automations_get_prompt to fetch the prompt for one automation, or automations_get for the rest of its config. Pass `name` to filter rows by case-insensitive substring match on the automation name, and `group` to keep only one group. Archived automations are left out unless `archived` is true.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		name: z
			.string()
			.min(1)
			.nullish()
			.describe(
				"Filter rows by case-insensitive substring match on automation name.",
			),
		group: z
			.string()
			.nullish()
			.describe(
				"Only automations in this group (case-insensitive exact match).",
			),
		archived: z
			.boolean()
			.nullish()
			.describe("List archived automations instead of active ones."),
	}),
	async run(input, ctx) {
		const rows = await ctx.api.automation.list.query({
			...(input.name ? { name: input.name } : {}),
			...(input.archived ? { archived: true } : {}),
		});
		const group = normalizeAutomationGroup(input.group)?.toLowerCase();
		if (!group) return rows;
		return rows.filter((row) => row.group?.toLowerCase() === group);
	},
});
