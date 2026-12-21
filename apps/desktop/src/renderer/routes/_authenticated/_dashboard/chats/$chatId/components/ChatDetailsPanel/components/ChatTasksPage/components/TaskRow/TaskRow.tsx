import {
	type ChatState,
	type Task,
	taskCardInfo,
	taskWhen,
} from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { PersonFace } from "renderer/routes/_authenticated/_dashboard/chats/components/PersonFace";
import { TaskStatusRing } from "renderer/routes/_authenticated/_dashboard/chats/components/TaskStatusRing";

interface TaskRowProps {
	state: ChatState;
	task: Task;
	now: Date;
	onOpen: () => void;
	onToggle: () => void;
}

/** A task in the side panel's Tasks: the ring to tick, its title, when and who. Opens the task. */
export function TaskRow({ state, task, now, onOpen, onToggle }: TaskRowProps) {
	const { done, assignee } = taskCardInfo(state, task);
	const when = taskWhen(task, now);
	return (
		// biome-ignore lint/a11y/useSemanticElements: the row holds the ring's own button
		<div
			role="button"
			tabIndex={0}
			onClick={onOpen}
			onKeyDown={(event) => {
				if (event.target === event.currentTarget && event.key === "Enter")
					onOpen();
			}}
			className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-fill-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<TaskStatusRing
				status={task.status}
				title={task.title}
				size={16}
				className="mt-0.5"
				onToggle={onToggle}
			/>
			<span className="flex min-w-0 flex-1 flex-col">
				<span
					className={cn(
						"truncate text-sm",
						done && "text-muted-foreground line-through decoration-1",
					)}
				>
					{task.title}
				</span>
				<span className="flex min-w-0 items-center gap-2.5 text-muted-foreground text-xs empty:hidden">
					{when && (
						<span
							className={cn(
								"shrink-0",
								when.tone === "overdue" && !done && "text-destructive",
							)}
						>
							{when.label}
						</span>
					)}
					{assignee && (
						<span className="flex min-w-0 items-center gap-1">
							{assignee.kind === "dev" ? (
								<DevFace devId={assignee.id} size={14} />
							) : (
								<PersonFace
									personId={assignee.id}
									name={assignee.name}
									size="xs"
								/>
							)}
							<span className="truncate">{assignee.name}</span>
						</span>
					)}
				</span>
			</span>
		</div>
	);
}
