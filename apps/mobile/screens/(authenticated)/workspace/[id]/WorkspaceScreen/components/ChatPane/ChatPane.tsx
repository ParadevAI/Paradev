import { useLingui } from "@lingui/react/macro";
import type { UserContent } from "@superset/chat/protocol";
import { useSessionGoneHandoff } from "@superset/chat/react";
import { randomUUID } from "expo-crypto";
import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import {
	type ChatAttachment,
	ChatSessionView,
	type ChatSessionViewHandle,
	type ChatSessionViewProps,
} from "../../../components/ChatSessionView";
import { useChatOpenReport } from "../../../hooks/useChatOpenTelemetry";
import { resumeChat } from "../../../utils/resumeChat";
import { useChatLiveness } from "./hooks/useChatLiveness";
import { useChatRecovery } from "./hooks/useChatRecovery";
import { useReplacementHold } from "./hooks/useReplacementHold";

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
	| "readSession"
> & {
	onQueuePrompt: (content: UserContent[]) => void;
	/** The resumed chat runs under a new session id. */
	onReplaced: (sessionId: string) => Promise<void>;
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
		const reportOpen = useChatOpenReport();
		const answers = hostReady !== false;
		const [connection, setConnection] = useState(0);
		const [answered, setAnswered] = useState(answers);
		if (answered !== answers) {
			setAnswered(answers);
			if (answers) setConnection((count) => count + 1);
		}
		const liveness = useChatLiveness({
			transport: hostUrl === null ? null : getChatTransport(hostUrl),
			hostUrl,
			sessionId: answers ? sessionId : null,
			connection,
		});
		const checking = !answers || liveness.checking;

		const holdReplacement = useReplacementHold(hostUrl, host);
		const resume = useCallback(
			async (chat: { harness: string; harnessSessionId: string }) => {
				if (hostUrl === null) throw new Error("Chat is not connected");
				reportOpen({ resumed: true });
				const next = await resumeChat({
					transport: getChatTransport(hostUrl),
					workspaceId,
					chat: { sessionId, ...chat },
					commandId: randomUUID(),
				});
				if (next === sessionId) return;
				await holdReplacement(next);
				await onReplaced(next);
			},
			[
				hostUrl,
				workspaceId,
				sessionId,
				holdReplacement,
				onReplaced,
				reportOpen,
			],
		);
		const recovery = useChatRecovery({
			check: liveness.check,
			checking,
			recheck: liveness.recheck,
			resume,
			describe: errorCopy,
		});
		const sessionGone = useSessionGoneHandoff({
			sessionId,
			checking,
			checkedAt: liveness.checkedAt,
			recheck: liveness.recheck,
			onQueuePrompt,
		});
		const held = recovery.holding || sessionGone.holding;
		const stopped = recovery.stopped;
		const isStopped = stopped !== null;
		useEffect(() => {
			reportOpen({ promptsHeld: held, stopped: isStopped });
		}, [reportOpen, held, isStopped]);
		const harness = liveness.check?.session?.harness;
		const agentConfigId = liveness.check?.session?.agentConfigId ?? undefined;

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
				readSession={liveness.read}
				agentGone={
					liveness.check?.live === false && liveness.check.session !== null
				}
				holdPendingPrompts={held}
				onReconnect={liveness.recheck}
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
											onRetry: recovery.resume,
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
