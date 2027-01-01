import { Trans, useLingui } from "@lingui/react/macro";
import { type ChatState, type Task, taskAssignee } from "@superset/chats-core";
import type { TaskActions } from "@superset/chats-sync";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { LuEllipsis, LuPlay, LuRotateCw, LuTrash2 } from "react-icons/lu";
import { TaskStatusRing } from "renderer/routes/_authenticated/_dashboard/chats/components/TaskStatusRing";

interface TaskMenuProps {
	state: ChatState;
	task: Task;
	taskActions: TaskActions;
	/** The task is about to go: leave it. */
	onDelete: () => void;
}

export function TaskMenu({
	state,
	task,
	taskActions,
	onDelete,
}: TaskMenuProps) {
	const { t } = useLingui();
	const assignee = taskAssignee(state, task);
	const dev = assignee?.kind === "dev" ? assignee : null;
	const done = task.status === "done";
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={t({ message: "More" })}
					className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
				>
					<LuEllipsis className="size-4" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-48">
				{!done && dev && (
					<DropdownMenuItem onSelect={() => void taskActions.start(task.id)}>
						{task.status === "todo" ? (
							<>
								<LuPlay className="size-3.5" />
								<Trans>Start {dev.name} now</Trans>
							</>
						) : (
							<>
								<LuRotateCw className="size-3.5" />
								<Trans>Ask {dev.name} to restart</Trans>
							</>
						)}
					</DropdownMenuItem>
				)}
				{!dev && task.status === "todo" && (
					<DropdownMenuItem onSelect={() => void taskActions.start(task.id)}>
						<TaskStatusRing status="in_progress" size={14} />
						<Trans>Mark in progress</Trans>
					</DropdownMenuItem>
				)}
				{!done && <DropdownMenuSeparator />}
				<DropdownMenuItem
					variant="destructive"
					onSelect={() => {
						onDelete();
						void taskActions.remove(task.id);
					}}
				>
					<LuTrash2 className="size-3.5" />
					<Trans>Delete task</Trans>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
