import { useLingui } from "@lingui/react/macro";
import type { UserContent } from "@superset/chat/protocol";
import { useSessionGoneHandoff } from "@superset/chat/react";
import { forwardRef, useImperativeHandle, useRef } from "react";
import {
	type ChatAttachment,
	ChatSessionView,
	type ChatSessionViewHandle,
	type ChatSessionViewProps,
} from "../../../components/ChatSessionView";
import { useChatHold } from "../../../hooks/useChatHold";
import { useBackgroundChatsStore } from "../../../stores/backgroundChatsStore";

export interface ChatPaneHandle {
	/** `attachments` is read only when the chat takes the prompt now. */
	send: (
		text: string,
		attachments?: () => Promise<ChatAttachment[]>,
	) => Promise<void>;
	saveEdit: ChatSessionViewHandle["saveEdit"];
}

type ChatPaneProps = Omit<
	ChatSessionViewProps,
	| "agentGone"
	| "holdPendingPrompts"
	| "onReconnect"
	| "onSessionGone"
	| "notice"
	| "onNewChat"
> & {
	onQueuePrompt: (content: UserContent[]) => void;
	/** The resumed chat runs under a new session id. */
	onReplaced: (sessionId: string) => void;
	onStartNew: (chat: { harness: string; agentConfigId?: string }) => void;
	notice?: ChatSessionViewProps["notice"];
};

/** One chat, from its stored copy to its live session: desktop AcpChatPane's checks, resume and held prompts. */
export const ChatPane = forwardRef<ChatPaneHandle, ChatPaneProps>(
	function ChatPane(
		{ onQueuePrompt, onReplaced, onStartNew, notice, ...view },
		ref,
	) {
		const { t } = useLingui();
		const { sessionId, workspaceId, host, hostUrl, hostReady } = view;
		const hold = useChatHold({
			sessionId,
			workspaceId,
			host,
			hostUrl,
			hostReady,
			onReplaced,
		});
		const sessionGone = useSessionGoneHandoff({
			sessionId,
			checking: hold.checking,
			checkedAt: hold.checkedAt,
			recheck: hold.recheck,
			onQueuePrompt,
		});
		const sending = useBackgroundChatsStore(
			(state) => sessionId in state.sending,
		);
		const held = hold.held || sessionGone.holding || sending;
		const { stopped } = hold;
		const harness = hold.session?.harness;
		const agentConfigId = hold.session?.agentConfigId ?? undefined;

		const chatRef = useRef<ChatSessionViewHandle>(null);
		useImperativeHandle(
			ref,
			() => ({
				send: async (text, attachments) => {
					if (stopped)
						throw new Error(t({ message: "This chat was stopped." }));
					if (held) {
						if (attachments)
							throw new Error(
								t({
									message:
										"Attachments can't be sent until the chat is ready. Your message and attachments are still in the composer.",
								}),
							);
						if (text.trim()) onQueuePrompt([{ type: "text", text }]);
						return;
					}
					if (!chatRef.current) throw new Error("Chat is not connected");
					await chatRef.current.send(text, (await attachments?.()) ?? []);
				},
				saveEdit: async () => {
					if (!chatRef.current) throw new Error("Chat is not connected");
					return chatRef.current.saveEdit();
				},
			}),
			[stopped, held, onQueuePrompt, t],
		);

		return (
			<ChatSessionView
				{...view}
				agentGone={hold.agentGone}
				holdPendingPrompts={held}
				onReconnect={hold.recheck}
				onNewChat={
					harness ? () => onStartNew({ harness, agentConfigId }) : undefined
				}
				notice={
					stopped
						? {
								message: t({ message: "This chat was stopped." }),
								...(stopped.resumable
									? {
											action: t({ message: "Resume" }),
											onRetry: hold.resume,
										}
									: {}),
								...(harness
									? {
											secondaryAction: t({ message: "Start a new chat" }),
											onSecondary: () => onStartNew({ harness, agentConfigId }),
										}
									: {}),
								detail: stopped.detail,
							}
						: notice
				}
				onSessionGone={sessionGone.onSessionGone}
				ref={chatRef}
			/>
		);
	},
);
