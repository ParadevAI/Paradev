import { positional } from "@superset/cli-framework";
import { automationsGet } from "@superset/tools/operations/automations/get";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Show a single automation's configuration",
	args: [positional("id").required().desc("Automation id")],
	run: async ({ ctx, args }) => {
		const { data } = await runOperation(
			automationsGet,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return { data };
	},
});
