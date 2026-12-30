import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type { ChatActions } from "../chatActions/chatActions.ts";
import { REPLY_TO } from "../updateTool/updateTool.ts";

/** Posts the Dev's reply in the chat for its running turn. */
export type PostReply = (
	text: string,
	replyTo?: string,
	toolCallId?: string,
) => Promise<void>;

const ReplyParams = Type.Object({
	text: Type.String({
		description:
			"The message itself, in markdown. @Name mentions someone when one person or Dev here has that name",
	}),
	replyTo: Type.Optional(Type.String({ description: REPLY_TO })),
});

const POSTED =
	"Posted: that's your reply, and people in the chat can see it now.";
const END = "end the turn without more text (it isn't shown to anyone).";

const postedText = (openEvents: string[]) =>
	openEvents.length === 0
		? `${POSTED} You're done: ${END}`
		: `${POSTED} These events of this turn still have no report: ${openEvents.join(", ")}. Call \`report_event\` once for each, then ${END}`;

/**
 * The `reply` tool: the only way a Dev says something in the chat as its answer to a message. Its final text isn't
 * posted, so not calling it is staying quiet. The Dev's own tool, in its chat sessions only: subagents can't post.
 */
export function replyExtension(
	chat: Pick<ChatActions, "reply" | "openEvents">,
) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: "reply",
			label: "Reply",
			description:
				"Post your reply in this chat: the message itself, as people will read it. Keep it short: a sentence or two, about 60 words unless someone asked for detail. Call it once, at the end, with an answer for each request you handled and what you changed or now remember. Don't call it when the message wasn't for you or needs nothing from you: then you stay quiet.",
			promptSnippet:
				"Post your reply in the chat (not calling it is staying quiet)",
			parameters: ReplyParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				const text = params.text.trim();
				if (!text)
					throw new Error(
						"The reply is empty: to stay quiet, don't call reply",
					);
				await chat.reply(text, params.replyTo?.trim() || undefined, toolCallId);
				// The reply is posted: an error here would make the model post it again.
				const open = await chat.openEvents?.().catch(() => []);
				return {
					content: [{ type: "text" as const, text: postedText(open ?? []) }],
					details: undefined,
				};
			},
		});
	};
}
