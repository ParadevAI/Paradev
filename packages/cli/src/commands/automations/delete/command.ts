import { positional } from "@superset/cli-framework";
import { automationsDelete } from "@superset/tools/operations/automations/delete";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description:
		"Permanently delete an archived automation and its run history (archive it first)",
	args: [positional("id").required().desc("Automation id")],
	run: async ({ ctx, args }) => {
		const { message } = await runOperation(
			automationsDelete,
			{ id: args.id as string },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		);
		return { data: { ok: true }, message };
	},
});
