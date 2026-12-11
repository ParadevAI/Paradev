import { boolean, string } from "@superset/cli-framework";
import { pagesCommentsResolve } from "@superset/tools/operations/pages/comments-resolve";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";

export default command({
	description:
		"Mark a comment thread resolved — reply first, so the reader sees what changed",
	options: {
		threadId: string().alias("thread").required().desc("Thread id to resolve"),
		reopen: boolean().desc("Reopen the thread instead of resolving it"),
	},
	run: async ({ ctx, options }) =>
		runOperation(
			pagesCommentsResolve,
			{ threadId: options.threadId, resolved: !options.reopen },
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
