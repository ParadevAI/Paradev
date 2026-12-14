import { environmentsList } from "@superset/tools/operations/environments/list";
import { command } from "../../../lib/command";
import { createCliToolContext, runOperation } from "../../../lib/tool-context";

export default command({
	description: "List the environments a cloud workspace can start from",
	run: async ({ ctx }) =>
		runOperation(
			environmentsList,
			{},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
