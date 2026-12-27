import { positional } from "@superset/cli-framework";
import { automationsUnarchive } from "@superset/tools/operations/automations/unarchive";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "Restore an archived automation, paused (`resume` starts it)",
	aliases: ["restore"],
	args: [positional("id").required().desc("Automation id")],
	run: async ({ ctx, args }) => {
		const { message } = await runOperation(
			automationsUnarchive,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return { data: { ok: true }, message };
	},
});
