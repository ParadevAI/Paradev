import { Trans, useLingui } from "@lingui/react/macro";
import { type ChatState, type Task, taskAssignee } from "@superset/chats-core";
import {
	type LiveTurns,
	type SyncSignal,
	type TaskActions,
	workingOnTask,
} from "@superset/chats-sync";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { LuLoaderCircle } from "react-icons/lu";
import { useTaskActivity } from "../../hooks/useTaskActivity";
import { SidePanelComposer } from "../SidePanelComposer";
import { SidePanelHeader } from "../SidePanelHeader";
import { TaskDetails } from "../TaskDetails";
import { TaskMenu } from "../TaskMenu";
import { TaskActivityItem } from "./components/TaskActivityItem";

interface TaskPanelProps {
	state: ChatState;
	task: Task;
	taskActions: TaskActions;
	subscribe: (listener: (signal: SyncSignal) => void) => () => void;
	live: LiveTurns;
	now: Date;
	/** Returns to the chat's Tasks in the side panel. */
	onBack: () => void;
	onClose: () => void;
}

export function TaskPanel({
	state,
	task,
	taskActions,
	subscribe,
	live,
	now,
	onBack,
	onClose,
}: TaskPanelProps) {
	const { t } = useLingui();
	const assignee = taskAssignee(state, task);
	const { activity, loaded, add } = useTaskActivity(
		task.id,
		taskActions,
		subscribe,
	);
	const devName = assignee?.kind === "dev" ? assignee.name : null;
	const placeholder = devName
		? t({ message: `Comment, or tell ${devName} more…` })
		: t({ message: "Add a comment…" });

	return (
		<aside className="flex h-full flex-col">
			<SidePanelHeader
				parent={<Trans>Tasks</Trans>}
				title={task.title}
				onParent={onBack}
				onClose={onClose}
			>
				<TaskMenu
					state={state}
					task={task}
					taskActions={taskActions}
					onDelete={onBack}
				/>
			</SidePanelHeader>
			<div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-6">
				<TaskDetails
					state={state}
					task={task}
					taskActions={taskActions}
					now={now}
					isWorking={workingOnTask(live, task)}
				/>
				<section className="mt-8">
					<h3 className="pb-1 font-medium text-muted-foreground text-xs">
						<Trans>Activity</Trans>
					</h3>
					{loaded ? (
						<ul className="flex flex-col">
							{activity.map((entry) => (
								<TaskActivityItem
									key={entry.id}
									state={state}
									entry={entry}
									now={now}
								/>
							))}
						</ul>
					) : (
						<div className="flex justify-center py-3">
							<SpinningIcon
								icon={LuLoaderCircle}
								className="size-4 animate-spin text-muted-foreground"
							/>
						</div>
					)}
				</section>
			</div>
			<div className="shrink-0 px-4 pb-4">
				<SidePanelComposer
					key={task.id}
					placeholder={placeholder}
					sendLabel={t({ message: "Send comment" })}
					onSend={async (text) => {
						const entry = await taskActions.comment(task.id, text);
						if (entry) add(entry);
						return entry !== null;
					}}
				/>
			</div>
		</aside>
	);
}
