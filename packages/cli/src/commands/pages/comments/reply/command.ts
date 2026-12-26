import { positional, string } from "@superset/cli-framework";
import { pagesCommentsReply } from "@superset/tools/operations/pages/comments-reply";
import { command } from "../../../../lib/command";
import {
	createCliToolContext,
	runOperation,
} from "../../../../lib/tool-context";
import { agentSessionId } from "../agentSession";

export default command({
	description:
		"Reply to a comment thread — answer only threads handed off to this session",
	options: {
		threadId: string().alias("thread").required().desc("Thread id to reply to"),
	},
	args: [positional("body").required().desc("Reply text")],
	run: async ({ ctx, options, args }) =>
		runOperation(
			pagesCommentsReply,
			{
				threadId: options.threadId,
				body: args.body as string,
				agentSessionId: agentSessionId(),
			},
			createCliToolContext(ctx, { host: undefined, local: undefined }),
		),
});
