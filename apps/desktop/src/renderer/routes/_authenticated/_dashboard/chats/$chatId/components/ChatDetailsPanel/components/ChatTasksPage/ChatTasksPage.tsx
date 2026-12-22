import { Trans } from "@lingui/react/macro";
import type { ChatState, Task } from "@superset/chats-core";
import { LuSquareCheck } from "react-icons/lu";
import { TaskRow } from "./components/TaskRow";

interface ChatTasksPageProps {
	state: ChatState;
	tasks: Task[];
	/** The Dev a person asks for a task here, when there is one. */
	devName: string | null;
	now: Date;
	onOpenTask: (taskId: string) => void;
	onToggle: (taskId: string) => void;
}

/**
 * The chat's tasks, open first. There is no way to add one here: a person
 * asks a Dev in the chat, and the Dev makes it.
 */
export function ChatTasksPage({
	state,
	tasks,
	devName,
	now,
	onOpenTask,
	onToggle,
}: ChatTasksPageProps) {
	if (tasks.length === 0) {
		return (
			<div className="flex flex-col items-center gap-2 px-6 pt-10 text-center">
				<LuSquareCheck className="size-6 text-muted-foreground" />
				<p className="font-medium text-sm">
					<Trans>No tasks yet</Trans>
				</p>
				<p className="text-muted-foreground text-xs">
					{devName ? (
						<Trans>Ask {devName} in the chat, and it adds them here.</Trans>
					) : (
						<Trans>Ask a Dev in the chat, and it adds them here.</Trans>
					)}
				</p>
			</div>
		);
	}
	const open = tasks.filter((task) => task.status !== "done");
	const done = tasks.filter((task) => task.status === "done");
	const row = (task: Task) => (
		<TaskRow
			key={task.id}
			state={state}
			task={task}
			now={now}
			onOpen={() => onOpenTask(task.id)}
			onToggle={() => onToggle(task.id)}
		/>
	);
	return (
		<div className="flex flex-col gap-4 px-2 pb-6">
			{open.length > 0 && (
				<section className="flex flex-col">{open.map(row)}</section>
			)}
			{done.length > 0 && (
				<section className="flex flex-col">
					<h3 className="px-2 pb-1 font-medium text-muted-foreground text-xs">
						<Trans context="task status">Done</Trans>
					</h3>
					{done.map(row)}
				</section>
			)}
		</div>
	);
}
