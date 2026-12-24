import { Trans, useLingui } from "@lingui/react/macro";
import {
	type Chat,
	type ChatState,
	devToAsk,
	type Task,
	taskTimeline,
	threadDevId,
	threadView,
} from "@superset/chats-core";
import { EMPTY_LIVE, olderMessagesOf, threadTurns } from "@superset/chats-sync";
import { type ReactNode, useMemo } from "react";
import type { ChatsStore } from "../../../hooks/useChatsStore";
import { taskTab } from "../../../stores/threadTabsStore";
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
	/** The task's menu, where nothing above the task shows it. */
	menu?: ReactNode;
}

/** A task with its thread: what happened to the task and what was said about it, in one list with one box to write in. */
export function TaskConversation({
	state,
	chat,
	task,
	chats,
	now,
	open,
	menu,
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
	const { activity, loaded } = useTaskActivity(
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

	const controls = useConversation({
		state: view,
		chatId: chat.id,
		talk,
		open,
		isThread: true,
	});

	const answeringDevId = threadDevId(state, {
		chatId: chat.id,
		taskId: task.id,
		devId: null,
	});
	const devName = answeringDevId && state.devs[answeringDevId]?.name;
	const askedName = devToAsk(state, chat)?.name;
	const placeholder = devName
		? t({ message: `Message ${devName} about this task` })
		: askedName
			? t({ message: `Write about this task, or ask @${askedName}` })
			: t({ message: "Write about this task" });
	return (
		<Conversation
			{...frame}
			state={view}
			chat={chat}
			controls={controls}
			turns={threadId ? threadTurns(turns, threadId) : EMPTY_LIVE}
			now={now}
			draftKey={taskTab(task.id)}
			placeholder={placeholder}
			top={
				<div className="px-4 pt-2">
					<TaskDetails
						state={state}
						task={task}
						taskActions={taskActions}
						now={now}
						menu={menu}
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
