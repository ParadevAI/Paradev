import { getConnector } from "@superset/shared/connectors";
import {
	type PluginConnectReason,
	pluginConnectStructuredContent,
} from "@superset/shared/plugins/connect-request";
import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";
import { loadCatalog, pluginStatus, STATUS_ORDER } from "./catalog";

const REASONS: Record<
	Exclude<ReturnType<typeof pluginStatus>, "ready">,
	PluginConnectReason
> = {
	not_installed: "not_installed",
	disabled: "disabled",
	needs_connection: "not_connected",
};

export const pluginsRequestConnection = defineOperation({
	name: "plugins_request_connection",
	cli: ["plugins", "request-connection"],
	title: "Ask the user to set up a plugin",
	description:
		"Show the user a card in the chat to install, turn on or connect a plugin that plugins_search found but that is not ready. After you call it, stop and tell the user what the plugin will do for them: once they finish, the chat restarts you with the plugin's tools and you continue the task. Do not call it for a plugin whose status is ready.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		plugin: z.string().min(1).describe("Plugin name from plugins_search."),
		marketplace: z
			.string()
			.min(1)
			.optional()
			.describe(
				"Marketplace from plugins_search, when two plugins share a name.",
			),
	}),
	async run(input, ctx) {
		const rows = (await loadCatalog(ctx)).filter(
			(row) =>
				row.name === input.plugin &&
				(!input.marketplace || row.marketplace === input.marketplace),
		);
		const [row] = rows.sort(
			(a, b) => STATUS_ORDER[pluginStatus(a)] - STATUS_ORDER[pluginStatus(b)],
		);
		if (!row) {
			throw new ToolError(
				`No plugin named "${input.plugin}". Call plugins_search to find one.`,
			);
		}
		const status = pluginStatus(row);
		if (status === "ready") {
			return {
				status,
				plugin: row.name,
				displayName: row.displayName,
				message: `${row.displayName} is ready. If its tools are missing, ask the user to start a new chat.`,
			};
		}
		return {
			status,
			message: `Showed the user a card in the chat to set up ${row.displayName}. Stop here; the chat continues once they finish. Where the user sees no card, as in a terminal, tell them to set up ${row.displayName} in Paradev under Plugins, then ask again.`,
			...pluginConnectStructuredContent({
				plugin: row.name,
				marketplace: row.marketplace,
				connector: row.connector,
				connectorLabel: row.connector
					? (getConnector(row.connector)?.displayName ?? row.displayName)
					: row.displayName,
				connectUrl: null,
				reason: REASONS[status],
				accounts: [],
			}),
		};
	},
	summary: (output) => output.message,
});
