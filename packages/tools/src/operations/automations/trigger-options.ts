import { z } from "zod";
import { defineOperation } from "../../operation";

export const TRIGGER_OPTION_GROUPS = [
	"github",
	"linear",
	"sentry",
	"microsoftTeams",
	"google",
	"notion",
	"slack",
] as const;

export const automationsTriggerOptions = defineOperation({
	name: "automations_trigger_options",
	cli: ["automations", "trigger-options"],
	title: "List trigger options",
	description:
		"List the values an event trigger can filter on for one connected provider — Slack channels, GitHub repositories, Linear teams and projects, Sentry projects, Notion data sources, Gmail labels and people. Call this before writing a {mode:'list', ids:[...]} scope in automations_create or automations_update: those ids are provider ids, and a name will not match. Each list comes back keyed by name, and a list is empty both when the organization has not connected that provider and when the lookup failed (a revoked token, or the provider being down) — so treat empty as unknown and ask the user to check the connection rather than reporting it as not connected.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		group: z
			.enum(TRIGGER_OPTION_GROUPS)
			.describe(
				"Provider option group. 'google' returns Gmail labels and people; 'microsoftTeams' is Teams.",
			),
	}),
	run: (input, ctx) =>
		ctx.api.integration.triggerOptions.query({
			organizationId: ctx.organizationId,
			group: input.group,
		}),
	summary(output, input) {
		const counts = Object.entries(output)
			.map(([key, values]) => `${key}: ${values.length}`)
			.join(", ");
		return counts
			? `${input.group} — ${counts}`
			: `${input.group} is not connected, or offers no lists`;
	},
});
