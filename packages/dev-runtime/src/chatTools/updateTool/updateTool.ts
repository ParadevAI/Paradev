import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type { ChatActions } from "../chatActions/chatActions.ts";

/** Posts a message in the chat as the Dev's running turn. */
export type PostUpdate = (
	text: string,
	replyTo?: string,
	toolCallId?: string,
) => Promise<void>;

/** The `replyTo` parameter of `reply` and `send_update`. */
export const REPLY_TO =
	"The message you're answering, to quote it over yours: its id as your input names it (#1a2b3c4d). Use it in a busy group, when it isn't clear which message you answer";

const UpdateParams = Type.Object({
	text: Type.String({
		description:
			"The message, in markdown. @Name mentions someone when one person or Dev here has that name",
	}),
	replyTo: Type.Optional(Type.String({ description: REPLY_TO })),
});

const POSTED =
	"Posted: people in the chat can see it now. Don't repeat it in your reply; reply with only what's new since, or not at all.";

/**
 * The `send_update` tool: posts a message in the chat at once, mid-turn, for what people should see before the
 * Dev's reply (the `reply` tool) or, in a task or a trigger's turn, the only way it speaks in the chat. The Dev's
 * own tool only: subagents can't post.
 */
export function updateExtension(chat: Pick<ChatActions, "sendUpdate">) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: "send_update",
			label: "Update",
			description:
				'Post a message in this chat now, while you keep working: an "on it" before long work, progress worth knowing, something people should see before you carry on. Keep it to a line or two. Not for your answer: that\'s the reply tool.',
			promptSnippet:
				"Post an interim update in the chat while you keep working",
			parameters: UpdateParams,
			executionMode: "sequential",
			async execute(toolCallId, params) {
				const text = params.text.trim();
				if (!text) throw new Error("The update is empty");
				await chat.sendUpdate(
					text,
					params.replyTo?.trim() || undefined,
					toolCallId,
				);
				// The model reads this right after posting: the moment it might otherwise repeat the update in its reply.
				return {
					content: [{ type: "text" as const, text: POSTED }],
					details: undefined,
				};
			},
		});
	};
}
