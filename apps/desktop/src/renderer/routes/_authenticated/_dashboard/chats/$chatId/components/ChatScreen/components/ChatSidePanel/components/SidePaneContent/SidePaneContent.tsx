import { ChatDetailsPanel } from "../../../../../ChatDetailsPanel";
import { MessageDetailsPanel } from "../../../../../MessageDetailsPanel";
import { PagePanel } from "../../../../../PagePanel";
import { PaneGone } from "../../../../../PaneGone";
import { TaskPanel } from "../../../../../TaskPanel";
import { TaskThreadPanel } from "../../../../../TaskThreadPanel";
import { WorkspaceChatPanel } from "../../../../../WorkspaceChatPanel";
import type { SidePaneData } from "../../../../types";
import { useSidePanelContent } from "../../providers/SidePanelProvider";

interface SidePaneContentProps {
	data: SidePaneData;
	/** Shows one of the New Tab's choices in its place. */
	onPick: (data: SidePaneData) => void;
	/** The title of a page or a workspace, once it is known. */
	onTitle: (title: string) => void;
	onClose: () => void;
}

export function SidePaneContent({
	data,
	onPick,
	onTitle,
	onClose,
}: SidePaneContentProps) {
	const {
		state,
		chat,
		title,
		now,
		chats,
		triggers,
		findMessage,
		scope,
		onScope,
		open,
		openPane,
		onExpandTask,
		onOpenThread,
		onShowMessage,
		onSend,
	} = useSidePanelContent();

	switch (data.kind) {
		case "task": {
			const task = state.tasks.find(({ id }) => id === data.taskId);
			if (!task) return <PaneGone />;
			return onExpandTask ? (
				<TaskThreadPanel
					key={task.id}
					state={state}
					chat={chat}
					task={task}
					chats={chats}
					now={now}
					open={open}
					onExpand={() => onExpandTask(task.id)}
					onDelete={onClose}
				/>
			) : (
				<TaskPanel
					key={task.id}
					state={state}
					task={task}
					taskActions={chats.taskActions}
					subscribe={chats.live.subscribe}
					live={chats.turns}
					now={now}
					onDelete={onClose}
				/>
			);
		}
		case "message": {
			const message = findMessage(data.messageId);
			if (!message) return <PaneGone />;
			return (
				<MessageDetailsPanel
					state={state}
					message={message}
					load={chats.live.messageDetails}
					showsWork={
						!!message.authorDevId && chats.showsWork(message.authorDevId)
					}
				/>
			);
		}
		case "workspace":
			return (
				<WorkspaceChatPanel
					key={data.workspaceId}
					workspaceId={data.workspaceId}
					title={data.title}
					onTitle={onTitle}
				/>
			);
		case "page":
			return (
				<PagePanel
					key={data.slug}
					slug={data.slug}
					title={data.title}
					onTitle={onTitle}
				/>
			);
		default:
			return (
				<ChatDetailsPanel
					state={state}
					chat={chat}
					title={title}
					now={now}
					page={data}
					onPick={(kind) => onPick({ kind })}
					triggers={triggers}
					onTrigger={(triggerId) => openPane({ kind: "trigger", triggerId })}
					scope={scope}
					onScope={onScope}
					onOpenTask={open.openTask}
					onToggleTask={(taskId) =>
						chats.dispatch({ type: "toggle-task", taskId })
					}
					onShowMessage={onShowMessage}
					onOpenThread={onOpenThread}
					onSend={onSend}
				/>
			);
	}
}
