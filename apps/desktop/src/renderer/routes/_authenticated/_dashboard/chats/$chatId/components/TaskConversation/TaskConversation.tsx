import { Trans, useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	type Task,
	taskAssignee,
	taskTimeline,
	threadView,
} from "@superset/chats-core";
import { EMPTY_LIVE, olderMessagesOf, threadTurns } from "@superset/chats-sync";
import { useMemo, useState } from "react";
import type { ChatsStore } from "../../../hooks/useChatsStore";
import { taskTab } from "../../../stores/threadTabsStore";
import { chatDraft, keepChatDraft } from "../../../utils/chatDrafts";
import { useConversation } from "../../hooks/useConversation";
import { useTaskActivity } from "../../hooks/useTaskActivity";
import { Conversation, type ConversationFrame } from "../Conversation";
import { ConversationLoading } from "../ConversationLoading";
import { LoadFailed } from "../LoadFailed";
import type { MessageActions } from "../MessageItem";
import { TaskDetails } from "../TaskDetails";
import { useTaskThread } from "./hooks/useTaskThread";

const NO_THREAD = "";

interface TaskConversationProps extends ConversationFrame {
	state: ChatState;
	chat: Chat;
	task: Task;
	chats: Pick<
		ChatsStore,
		"threadSync" | "threadTalks" | "taskActions" | "live" | "turns"
	>;
	now: Date;
	open: Pick<MessageActions, "details" | "openTask" | "openTrigger">;
}

/** A task with its thread: what happened to the task and what was said about it, in one list with one box to write in. */
export function TaskConversation({
	state,
	chat,
	task,
	chats,
	now,
	open,
	...frame
}: TaskConversationProps) {
	const { t } = useLingui();
	const { threadSync, threadTalks, taskActions, live, turns } = chats;
	const { threadId, status, retry } = useTaskThread({
		state,
		task,
		threadSync,
		subscribe: live.subscribe,
	});
	const { activity, loaded, add } = useTaskActivity(
		task.id,
		taskActions,
		live.subscribe,
	);
	const talk = useMemo(
		() => (threadId ? threadTalks.of(chat.id, threadId) : undefined),
		[threadTalks, chat.id, threadId],
	);
	const isReady = loaded && status === "ready";
	const view = useMemo(() => {
		const thread = threadView(state, threadId ?? NO_THREAD, chat.id);
		if (!isReady) return { ...thread, messages: [], olderMessages: {} };
		return {
			...thread,
			messages: taskTimeline(
				state,
				chat.id,
				activity,
				{
					messages: thread.messages,
					hasOlder: olderMessagesOf(thread, chat.id).hasMore,
				},
				now,
			),
		};
	}, [state, threadId, chat.id, activity, isReady, now]);

	const draftKey = taskTab(task.id);
	const [restored, setRestored] = useState(0);
	/** The server makes the thread of a task that has none when someone comments on it. */
	const comment = async (text: string) => {
		const entry = await taskActions.comment(task.id, text);
		if (entry) return add(entry);
		if (chatDraft(draftKey)) return;
		keepChatDraft(draftKey, {
			attachments: [],
			segments: [{ type: "text", text }],
		});
		setRestored((count) => count + 1);
	};
	const controls = useConversation({
		state: view,
		chatId: chat.id,
		talk,
		open,
		sendText: threadId ? undefined : (text) => void comment(text),
		filesNeed: threadId ? "nothing" : "thread",
		isThread: true,
	});

	const assignee = taskAssignee(state, task);
	const devName = assignee?.kind === "dev" ? assignee.name : null;
	return (
		<Conversation
			key={restored}
			{...frame}
			state={view}
			chat={chat}
			controls={controls}
			turns={threadId ? threadTurns(turns, threadId) : EMPTY_LIVE}
			now={now}
			draftKey={draftKey}
			placeholder={
				devName
					? t({ message: `Message ${devName} about this task` })
					: t({ message: "Write about this task" })
			}
			top={
				<div className="px-4 pt-2">
					<TaskDetails
						state={state}
						task={task}
						taskActions={taskActions}
						now={now}
					/>
					<h3 className="mt-8 pb-1 font-medium text-muted-foreground text-xs">
						<Trans>Activity</Trans>
					</h3>
				</div>
			}
			intro={
				status === "error" ? (
					<LoadFailed onRetry={retry}>
						<Trans>Couldn't load the conversation.</Trans>
					</LoadFailed>
				) : (
					!isReady && <ConversationLoading />
				)
			}
		/>
	);
}
