import { positional } from "@superset/cli-framework";
import { automationsArchive } from "@superset/tools/operations/automations/archive";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Archive an automation (stops its triggers and hides it; `unarchive` restores it)",
	args: [positional("id").required().desc("Automation id")],
	run: async ({ ctx, args }) => {
		const { message } = await runOperation(
			automationsArchive,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return { data: { ok: true }, message };
	},
});
