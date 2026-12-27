import { positional } from "@superset/cli-framework";
import { automationsPause } from "@superset/tools/operations/automations/pause";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Pause an automation (stops its schedules and event triggers)",
	args: [positional("id").required().desc("Automation id")],
	run: ({ ctx, args }) =>
		runOperation(
			automationsPause,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
