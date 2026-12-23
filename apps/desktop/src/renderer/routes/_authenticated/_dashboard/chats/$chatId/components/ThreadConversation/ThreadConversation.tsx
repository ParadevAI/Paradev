import { Trans, useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	chatDevs,
	chatTitle,
	findThread,
	threadDevId,
	threadView,
} from "@superset/chats-core";
import { isNewThread, threadTurns } from "@superset/chats-sync";
import { useMemo } from "react";
import type { ChatsStore } from "../../../hooks/useChatsStore";
import { useConversation } from "../../hooks/useConversation";
import { useOpenThread } from "../../hooks/useOpenThread";
import { Conversation, type ConversationFrame } from "../Conversation";
import { ConversationLoading } from "../ConversationLoading";
import { LoadFailed } from "../LoadFailed";
import type { MessageActions } from "../MessageItem";
import { NewThreadIntro } from "./components/NewThreadIntro";
import { ThreadOrigin } from "./components/ThreadOrigin";

interface ThreadConversationProps extends ConversationFrame {
	state: ChatState;
	chat: Chat;
	/** The thread, or a new one that its first message makes. */
	threadId: string;
	chats: Pick<ChatsStore, "threadSync" | "threadTalks" | "live" | "turns">;
	now: Date;
	open: Pick<MessageActions, "details" | "openTask" | "openTrigger">;
}

/** One thread of a chat. A task's thread shows with its task: see `TaskConversation`. */
export function ThreadConversation({
	state,
	chat,
	threadId,
	chats,
	now,
	open,
	...frame
}: ThreadConversationProps) {
	const { t } = useLingui();
	const { threadSync, threadTalks, live, turns } = chats;
	const isNew = isNewThread(threadId);
	const thread = findThread(state, threadId);
	const talk = useMemo(
		() => threadTalks.of(chat.id, threadId),
		[threadTalks, chat.id, threadId],
	);
	const view = useMemo(
		() => threadView(state, threadId, chat.id),
		[state, threadId, chat.id],
	);
	const { status, retry } = useOpenThread({
		state,
		threadId,
		open: threadSync.open,
		subscribe: live.subscribe,
	});
	const controls = useConversation({
		state: view,
		chatId: chat.id,
		talk,
		open,
		filesNeed: isNew ? "words" : "nothing",
		isThread: true,
	});

	const title = chatTitle(state, chat);
	const devName = isNew
		? chat.kind === "direct"
			? title
			: undefined
		: thread && state.devs[threadDevId(state, thread) ?? ""]?.name;
	const groupDevName = chatDevs(state, chat).find(
		(dev) => dev.kind === "group",
	)?.name;
	const placeholder = devName
		? isNew
			? t({ message: `What should ${devName} do?` })
			: t({ message: `Message ${devName} in this thread` })
		: groupDevName
			? t({
					message: `Message this thread, or @${groupDevName} to ask its Dev`,
				})
			: t({ message: "Message this thread" });

	return (
		<Conversation
			{...frame}
			state={view}
			chat={chat}
			controls={controls}
			turns={threadTurns(turns, threadId)}
			now={now}
			draftKey={threadId}
			placeholder={placeholder}
			intro={
				isNew ? (
					controls.messages.length === 0 && (
						<NewThreadIntro chat={chat} title={title} />
					)
				) : status === "loading" ? (
					<ConversationLoading />
				) : status === "error" ? (
					<LoadFailed onRetry={retry}>
						<Trans>Couldn't load the thread.</Trans>
					</LoadFailed>
				) : (
					thread && <ThreadOrigin state={state} thread={thread} />
				)
			}
		/>
	);
}
