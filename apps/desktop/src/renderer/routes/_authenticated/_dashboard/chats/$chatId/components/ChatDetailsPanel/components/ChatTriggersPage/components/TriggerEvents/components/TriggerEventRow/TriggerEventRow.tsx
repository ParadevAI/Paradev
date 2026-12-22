import { useLingui } from "@lingui/react/macro";
import { type ChatState, renderMentions } from "@superset/chats-core";
import { formatDateTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { listTime } from "../../../../../../../../../utils/listTime";
import { useEventStatus } from "../../../../../../../../hooks/useEventStatus";
import type { TriggerEvent } from "../../../../hooks/useTriggerEvents";

interface TriggerEventRowProps {
	event: TriggerEvent;
	state: ChatState;
	/** The Dev it went to, where the list has several Devs' events. */
	devName: string | null;
	now: Date;
	onOpenTask: (taskId: string) => void;
	onShowMessage: (messageId: string) => void;
}

/** One event: what came in, when and from whom, and what the Dev did with it. */
export function TriggerEventRow({
	event,
	state,
	devName,
	now,
	onOpenTask,
	onShowMessage,
}: TriggerEventRowProps) {
	const { t } = useLingui();
	const eventStatus = useEventStatus();
	const { title, from, outcome, link, messageId } = event;
	const { label, dot } = eventStatus(outcome);
	const at = new Date(event.at);
	const taskId = state.tasks.find((task) => task.id === event.taskId)?.id;
	const note =
		event.note &&
		renderMentions(
			event.note,
			(ref) =>
				(ref.kind === "dev"
					? state.devs[ref.id]?.name
					: state.members[ref.id]?.name) ?? t({ message: "someone" }),
		);
	const content = (
		<>
			<span className="flex min-w-0 items-baseline gap-2">
				<span className="line-clamp-2 min-w-0 flex-1 break-words font-medium text-sm">
					{title}
				</span>
				<time
					dateTime={at.toISOString()}
					title={formatDateTime(at)}
					className="shrink-0 text-muted-foreground text-xs tabular-nums"
				>
					{listTime(at, now)}
				</time>
			</span>
			<span className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
				<span
					aria-hidden="true"
					className={cn("size-1.5 shrink-0 rounded-full", dot)}
				/>
				<span className="truncate">
					{[label, from, devName].filter(Boolean).join(" · ")}
				</span>
			</span>
			{note && (
				<span className="line-clamp-3 break-words text-muted-foreground text-xs">
					{note}
				</span>
			)}
		</>
	);
	const row = "flex w-full min-w-0 flex-col gap-0.5 rounded-lg p-2 text-left";
	const open = taskId
		? () => onOpenTask(taskId)
		: messageId
			? () => onShowMessage(messageId)
			: null;
	return (
		<li>
			{link && !taskId ? (
				<a
					href={link}
					target="_blank"
					rel="noreferrer"
					className={cn(row, "hover:bg-fill-hover")}
				>
					{content}
				</a>
			) : open ? (
				<button
					type="button"
					onClick={open}
					className={cn(row, "hover:bg-fill-hover")}
				>
					{content}
				</button>
			) : (
				<div className={row}>{content}</div>
			)}
		</li>
	);
}
