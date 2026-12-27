import { string } from "@superset/cli-framework";
import { getHostId } from "@superset/shared/host-info";
import { pagesWatchList } from "@superset/tools/operations/pages/watch-list";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description: "List the pages this host is watching for comments",
	options: {
		workspace: string().desc("Only show pages watched from this workspace id"),
	},
	run: async ({ ctx, options }) => {
		const { data: watched } = await runOperation(
			pagesWatchList,
			{ hostId: getHostId(), workspaceId: options.workspace },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);

		if (watched.length === 0) {
			return { data: watched, message: "No pages are being watched." };
		}

		return {
			data: watched,
			table: watched.map((w) => ({
				TITLE: w.title,
				SLUG: w.slug,
				AGENT: w.agentId ?? "—",
				TERMINAL: w.terminalId,
			})),
		};
	},
});
