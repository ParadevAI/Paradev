import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createMcpCaller } from "../../caller";
import { defineTool } from "../../define-tool";

const OPTION_GROUPS = [
	"github",
	"linear",
	"sentry",
	"microsoftTeams",
	"google",
	"notion",
	"slack",
] as const;

export function register(server: McpServer): void {
	defineTool(server, {
		name: "automations_trigger_options",
		title: "List trigger options",
		annotations: {
			readOnlyHint: true,
			destructiveHint: false,
			openWorldHint: true,
		},
		description:
			"List the values an event trigger can filter on for one connected provider — Slack channels, GitHub repositories, Linear teams and projects, Sentry projects, Notion data sources, Gmail labels and people. A {mode:'list', ids:[...]} scope in automations_create or automations_update takes the provider ids this returns; a name will not match. Each list comes back keyed by name. A list is empty both when the organization has not connected that provider and when the lookup failed (a revoked token, or the provider being down), so an empty list does not show that the provider is not connected.",
		inputSchema: {
			group: z
				.enum(OPTION_GROUPS)
				.describe(
					"Provider option group. 'google' returns Gmail labels and people; 'microsoftTeams' is Teams.",
				),
		},
		handler: async (input, ctx) => {
			const caller = createMcpCaller(ctx);
			return caller.integration.triggerOptions({
				organizationId: ctx.organizationId,
				group: input.group,
			});
		},
	});
}
