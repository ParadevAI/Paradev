import { automationGroupInputSchema } from "@superset/shared/automation-group";
import { MACHINE_SIZES } from "@superset/shared/billing";
import { workspaceTagsInputSchema } from "@superset/shared/workspace-tags";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { automationIdInput, automationModelInput } from "./shared-inputs";
import { assertTriggersConnected } from "./trigger-connections";
import { triggersInput } from "./triggers-input";

export const automationsUpdate = defineOperation({
	name: "automations_update",
	cli: ["automations", "update"],
	title: "Update automation",
	description:
		"Update an existing automation (name, schedule, triggers, agent, host). Only the fields you pass change, except `triggers`, which replaces the whole trigger set. Caller must be the automation's owner. Use automations_set_prompt to change the prompt body. A schedule goes either in `rrule` or inside `triggers`, not both. Triggers for an integration the caller has not connected are refused.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: true,
		idempotentHint: true,
	},
	input: z.object({
		id: automationIdInput,
		name: z.string().min(1).max(200).optional(),
		agent: z
			.string()
			.min(1)
			.max(200)
			.optional()
			.describe(
				"Host agent instance id (UUID from Settings > Terminal > Terminal scripts) or presetId. A cloud automation runs 'claude' or 'codex'.",
			),
		model: automationModelInput,
		targetHostId: z
			.string()
			.min(1)
			.nullish()
			.describe(
				"'cloud' runs it in a cloud workspace started from environmentId, or the cloud workspace cloudWorkspaceId names.",
			),
		cloudWorkspaceId: z.string().uuid().nullish(),
		environmentId: z.string().uuid().nullish(),
		machineSize: z
			.enum(MACHINE_SIZES)
			.nullish()
			.describe(
				"Machine size of each run's new cloud workspace (cloud automations only). Null resets it to `large`.",
			),
		v2ProjectId: z
			.string()
			.uuid()
			.nullish()
			.describe("Pass null to switch to session mode (no project)."),
		v2WorkspaceId: z.string().uuid().nullish(),
		continueAgentSession: z
			.boolean()
			.optional()
			.describe(
				"Continue the agent session the previous run left, instead of starting another. With no pinned v2WorkspaceId or cloudWorkspaceId, the next run's workspace is kept and reused.",
			),
		enabled: z
			.boolean()
			.optional()
			.describe(
				"Resume (true) or pause (false) after the other changes are saved. To pause before editing, pause in a separate call first.",
			),
		rrule: z.string().min(1).max(500).optional(),
		dtstart: z
			.string()
			.datetime({ offset: true })
			.optional()
			.describe("First scheduled fire (ISO 8601)."),
		timezone: z.string().min(1).optional(),
		triggers: triggersInput,
		tags: workspaceTagsInputSchema
			.optional()
			.describe(
				"Workspace tags applied to each run's created workspace; each tag files it into a sidebar folder of the same name. Update replaces the whole set.",
			),
		group: automationGroupInputSchema
			.optional()
			.describe(
				"Group the automation is listed under in the automations table; null removes it from its group. Omit to keep the current group. At most 64 characters; a name matching an existing group in any case joins that group.",
			),
	}),
	async run({ enabled, ...input }, ctx) {
		if (input.rrule && input.triggers) {
			throw new ToolError(
				"Pass a schedule either as rrule or inside the trigger set, not both",
				"The server refuses the combination; add a schedule trigger to the set instead.",
			);
		}
		await assertTriggersConnected(ctx.api, ctx.organizationId, input.triggers);
		const updated = await ctx.api.automation.update.mutate(input);
		if (enabled === undefined) return updated;
		const toggled = await ctx.api.automation.setEnabled.mutate({
			id: input.id,
			enabled,
		});
		return { ...updated, ...toggled };
	},
	summary: (output) => `Updated automation "${output.name}"`,
});
