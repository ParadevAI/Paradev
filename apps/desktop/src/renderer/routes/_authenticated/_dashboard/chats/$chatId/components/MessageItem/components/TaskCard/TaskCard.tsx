import { Trans, useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	type Task,
	type TaskStatus,
	taskCardInfo,
	taskWhen,
} from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { LuBell } from "react-icons/lu";
import { useNow } from "renderer/hooks/useNow";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { PersonFace } from "renderer/routes/_authenticated/_dashboard/chats/components/PersonFace";
import { TaskStatusRing } from "renderer/routes/_authenticated/_dashboard/chats/components/TaskStatusRing";
import { THREAD_CARD } from "../../constants";

const NOW_TICK_MS = 60_000;

interface TaskCardProps {
	state: ChatState;
	task: Task;
	onOpen: () => void;
	onToggle: () => void;
}

/**
 * A task carried by a message: the ring to tick, its title, and one line with
 * where it stands, when and who has it. Drawn from the task itself, so it
 * stays current. Opens the task in the side panel.
 */
export function TaskCard({ state, task, onOpen, onToggle }: TaskCardProps) {
	const { t } = useLingui();
	const now = useNow(NOW_TICK_MS);
	const { done, waiting, working, assignee } = taskCardInfo(state, task);
	const when = taskWhen(task, now);
	const statusLabel: Record<TaskStatus, string> = {
		todo: t({ message: "To do", context: "task status" }),
		in_progress: t({ message: "In progress", context: "task status" }),
		done: t({ message: "Done", context: "task status" }),
	};
	return (
		// biome-ignore lint/a11y/useSemanticElements: the card holds the ring's own button
		<div
			role="button"
			tabIndex={0}
			onClick={onOpen}
			onKeyDown={(event) => {
				if (event.target === event.currentTarget && event.key === "Enter")
					onOpen();
			}}
			className={cn(
				THREAD_CARD,
				"flex w-80 max-w-full items-start gap-2.5 rounded-[18px] px-3.5 py-2.5 text-left",
			)}
		>
			<TaskStatusRing
				status={task.status}
				title={task.title}
				size={20}
				className="mt-0.5"
				onToggle={onToggle}
			/>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span
					className={cn(
						"truncate font-medium text-sm leading-6",
						done && "text-muted-foreground line-through decoration-1",
					)}
				>
					{task.title}
				</span>
				<span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-muted-foreground text-xs">
					{waiting ? (
						<span className="font-medium text-foreground">
							<Trans>Waiting for your answer</Trans>
						</span>
					) : (
						<span
							className={cn(
								"flex items-center gap-1.5",
								task.status === "in_progress" && "text-amber-500",
							)}
						>
							{working && (
								<span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
							)}
							{statusLabel[task.status]}
						</span>
					)}
					{when && (
						<span
							className={cn(
								"flex items-center gap-1",
								when.tone === "overdue" && "text-destructive",
							)}
						>
							{when.reminder && <LuBell className="size-3" />}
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
