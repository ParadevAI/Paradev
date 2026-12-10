import { z } from "zod";
import { defineOperation } from "../../operation";
import { loadCatalog, pluginStatus, rankPlugins } from "./catalog";

export const pluginsSearch = defineOperation({
	name: "plugins_search",
	cli: ["plugins", "search"],
	title: "Search plugins",
	description:
		"Find Paradev plugins that can do something for the user, such as reading email, filing issues or querying a database, across everything the user could use: installed, turned off, or not installed yet. Use this when the user asks for something an outside service could do and you have no tool for it. Each result has a status: ready (its tools are available), needs_connection, disabled or not_installed. For a plugin that is not ready, call plugins_request_connection so the user can set it up from the chat.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		query: z
			.string()
			.min(1)
			.describe(
				"What the user wants done or the service they named, e.g. 'linear issues' or 'send email'.",
			),
		limit: z.number().int().min(1).max(20).default(8),
	}),
	async run(input, ctx) {
		const matches = rankPlugins(
			await loadCatalog(ctx),
			input.query,
			input.limit,
		);
		return {
			plugins: matches.map((row) => ({
				name: row.name,
				displayName: row.displayName,
				marketplace: row.marketplace,
				description: row.description,
				category: row.category,
				status: pluginStatus(row),
			})),
		};
	},
	summary: (output) =>
		output.plugins.length === 0
			? "No plugin matches."
			: output.plugins
					.map((plugin) => `${plugin.name}: ${plugin.status}`)
					.join("\n"),
});
