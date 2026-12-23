import { Trans, useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	type Task,
	taskAssignee,
	taskAssigneeOptions,
} from "@superset/chats-core";
import {
	schedulePatch,
	type TaskActions,
	type TaskPatch,
} from "@superset/chats-sync";
import { cn } from "@superset/ui/utils";
import { type ReactNode, useEffect, useState } from "react";
import { TaskAssigneeMenu } from "renderer/routes/_authenticated/_dashboard/chats/components/TaskAssigneeMenu";
import { TaskStatusMenu } from "renderer/routes/_authenticated/_dashboard/chats/components/TaskStatusMenu";
import { TaskWhenMenu } from "renderer/routes/_authenticated/_dashboard/chats/components/TaskWhenMenu";
import { TaskDescription } from "./components/TaskDescription";
import { TaskLabelsMenu } from "./components/TaskLabelsMenu";

interface TaskDetailsProps {
	state: ChatState;
	task: Task;
	taskActions: TaskActions;
	now: Date;
	/** Says that the task's Dev is at work, where nothing else shows it. */
	isWorking?: boolean;
	/** At the right of the title. */
	menu?: ReactNode;
}

/** A task's title, status, time, assignee, labels and description, each changed in place. */
export function TaskDetails({
	state,
	task,
	taskActions,
	now,
	isWorking = false,
	menu,
}: TaskDetailsProps) {
	const { t } = useLingui();
	const [title, setTitle] = useState(task.title);
	useEffect(() => setTitle(task.title), [task.title]);
	const chat = state.chats.find((candidate) => candidate.id === task.chatId);
	const assignee = taskAssignee(state, task);
	const dev = assignee?.kind === "dev" ? assignee : null;
	const update = (patch: TaskPatch) => void taskActions.update(task.id, patch);
	const done = task.status === "done";
	return (
		<>
			<div className="flex items-start gap-2">
				<textarea
					rows={1}
					value={title}
					aria-label={t({ message: "Task title" })}
					onChange={(event) => setTitle(event.target.value)}
					onBlur={() => {
						const next = title.trim();
						if (next && next !== task.title) update({ title: next });
						else setTitle(task.title);
					}}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							event.currentTarget.blur();
						}
					}}
					className={cn(
						"field-sizing-content w-full resize-none bg-transparent font-semibold text-xl tracking-[-0.01em] outline-none",
						done && "text-muted-foreground line-through decoration-1",
					)}
				/>
				{menu}
			</div>
			<div className="mt-3 flex flex-wrap gap-1.5">
				<TaskStatusMenu
					status={task.status}
					onChange={(status) => update({ status })}
				/>
				<TaskWhenMenu
					value={task}
					devName={dev?.name ?? null}
					now={now}
					onChange={(schedule) => update(schedulePatch(task, schedule))}
				/>
				{chat && (
					<TaskAssigneeMenu
						assignee={assignee}
						options={taskAssigneeOptions(state, chat)}
						onChange={(value) => update({ assignee: value })}
					/>
				)}
				<TaskLabelsMenu taskId={task.id} />
			</div>
			{dev && isWorking && (
				<p className="mt-3 flex items-center gap-2 text-amber-500 text-sm">
					<span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
					<Trans>{dev.name} is working on it</Trans>
				</p>
			)}
			<div className="mt-4">
				<TaskDescription
					key={task.id}
					value={task.description}
					onSave={(description) => update({ description })}
				/>
			</div>
		</>
	);
}
