import { positional } from "@superset/cli-framework";
import { automationsRun } from "@superset/tools/operations/automations/run";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Trigger an automation to run immediately",
	args: [positional("id").required().desc("Automation id")],
	run: ({ ctx, args }) =>
		runOperation(
			automationsRun,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
