import * as p from "@clack/prompts";
import { boolean, CLIError, positional } from "@superset/cli-framework";
import { pagesDelete } from "@superset/tools/operations/pages/delete";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";
import { resolvePageId } from "../pageId";

export default command({
	description: "Delete a page and every version of it",
	args: [positional("page").required().desc("Page id or slug")],
	options: {
		yes: boolean().desc("Delete without asking"),
	},
	run: async ({ ctx, args, options }) => {
		// `../pageId`, never publish's own resolvePageId: that one creates a page
		// when it misses, so a typo here would create one and then delete it.
		const id = await resolvePageId(ctx, args.page as string);

		if (!options.yes) {
			if (!process.stdin.isTTY) {
				throw new CLIError(
					`This deletes page ${id} and every version of it.`,
					"Pass --yes to confirm.",
				);
			}
			const confirmed = await p.confirm({
				message: `Delete page ${id} and every version of it?`,
			});
			if (p.isCancel(confirmed) || !confirmed) {
				throw new CLIError("Cancelled");
			}
		}

		return runOperation(
			pagesDelete,
			{ id },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
	},
});
