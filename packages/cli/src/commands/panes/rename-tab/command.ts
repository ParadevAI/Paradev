import { boolean, CLIError, string } from "@superset/cli-framework";
import { command } from "../../../lib/command";
import { resolveHostClient } from "../../../lib/resolve-host-client";
import { callPanes, layoutResult, workspaceOptions } from "../shared";

export default command({
	description:
		"Rename a tab in the main area. --clear restores its automatic title",
	options: {
		...workspaceOptions,
		tab: string().required().desc("Tab ID"),
		title: string().desc("New tab title"),
		clear: boolean().desc("Remove the custom title"),
	},
	run: async ({ ctx, options }) => {
		const title = options.title?.trim();
		if (options.clear ? options.title != null : !title) {
			throw new CLIError(
				"Pass exactly one of --title and --clear",
				"Use --title NAME to rename the tab, or --clear to restore its automatic title",
			);
		}
		const client = await resolveHostClient(ctx, options);
		const result = await callPanes(() =>
			client.panes.renameTab.mutate({
				workspaceId: options.workspace,
				tabId: options.tab,
				title: options.clear ? undefined : title,
			}),
		);
		return layoutResult(
			options.clear
				? `Cleared the title of tab ${options.tab}`
				: `Renamed tab ${options.tab} to ${title}`,
			result,
		);
	},
});
