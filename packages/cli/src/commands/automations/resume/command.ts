import { positional } from "@superset/cli-framework";
import { automationsResume } from "@superset/tools/operations/automations/resume";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Resume a paused automation",
	args: [positional("id").required().desc("Automation id")],
	run: ({ ctx, args }) =>
		runOperation(
			automationsResume,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
