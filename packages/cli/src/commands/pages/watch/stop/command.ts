import { string } from "@superset/cli-framework";
import { getHostId } from "@superset/shared/host-info";
import { pagesWatchStop } from "@superset/tools/operations/pages/watch-stop";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";
import { pageRefFromArg } from "../../pageRef";

export default command({
	description: "Stop watching a page for comments",
	options: {
		page: string().required().desc("Page id or slug"),
	},
	run: async ({ ctx, options }) => {
		const { data } = await runOperation(
			pagesWatchStop,
			{ hostId: getHostId(), ...pageRefFromArg(options.page) },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return { data, message: `Stopped watching ${options.page}` };
	},
});
