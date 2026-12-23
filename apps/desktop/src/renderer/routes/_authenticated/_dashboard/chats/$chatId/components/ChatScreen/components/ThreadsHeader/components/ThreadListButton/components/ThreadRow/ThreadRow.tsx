import { useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	renderMentions,
	type Thread,
	type ThreadStatus,
	threadTitle,
} from "@superset/chats-core";
import {
	formatCompactRelativeTime,
	formatDateTime,
} from "@superset/i18n/format";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { cn } from "@superset/ui/utils";
import { LuCircleDashed, LuLoaderCircle } from "react-icons/lu";
import { useEventStatus } from "../../../../../../../../hooks/useEventStatus";
import { threadIcon } from "../../../../../../../../utils/threadIcon";

interface ThreadRowProps {
	state: ChatState;
	thread: Thread;
	status: ThreadStatus;
	/** A group: a row says which Dev is at work. */
	isGroup: boolean;
	now: Date;
	onOpen: () => void;
}

export function ThreadRow({
	state,
	thread,
	status,
	isGroup,
	now,
	onOpen,
}: ThreadRowProps) {
	const { t } = useLingui();
	const eventStatus = useEventStatus();
	const Icon = threadIcon(state, thread);
	const title =
		threadTitle(state, thread) ??
		(thread.taskId ? t({ message: "Task" }) : t({ message: "Thread" }));
	const isUnread = thread.unread > 0;

	const asked = () => {
		const mine = thread.questions.find(
			({ forUserId }) => forUserId === null || forUserId === state.meId,
		);
		const question = state.threadMessages?.[thread.id]?.messages.find(
			(message) => message.question?.id === mine?.id,
		)?.question;
		if (question) return question.title;
		return mine?.forUserId
			? t({ message: "Asking you" })
			: t({ message: "Asking anyone here" });
	};
	const working = () => {
		const turn = thread.turns.find((entry) => entry.status === "running");
		const name = isGroup && turn && state.devs[turn.devId]?.name;
		return name
			? t({ message: `${name} is working on it` })
			: t({ message: "Working on it" });
	};
	const outcome = () => {
		const event = thread.automationRunId
			? state.messages.find(
					(message) => message.automationRunId === thread.automationRunId,
				)
			: undefined;
		if (!event?.eventStatus) return null;
		return event.eventNote
			? renderMentions(
					event.eventNote,
					(ref) =>
						(ref.kind === "dev"
							? state.devs[ref.id]?.name
							: state.members[ref.id]?.name) ?? t({ message: "someone" }),
				)
			: eventStatus(event.eventStatus).label;
	};
	const line = {
		needsYou: asked,
		running: working,
		waiting: () => t({ message: "Starts when one finishes" }),
		done: outcome,
	}[status]();
	const at = new Date(thread.lastActiveAt);

	return (
		<li>
			<button
				type="button"
				onClick={onOpen}
				className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-fill-hover"
			>
				<span
					aria-hidden="true"
					className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground"
				>
					{status === "running" ? (
						<SpinningIcon
							icon={LuLoaderCircle}
							className="size-3.5 animate-spin"
						/>
					) : status === "waiting" ? (
						<LuCircleDashed className="size-3.5" />
					) : (
						<span
							className={cn(
								"size-2 rounded-full",
								status === "needsYou" ? "bg-highlight" : "bg-success",
							)}
						/>
					)}
				</span>
				<span className="flex min-w-0 flex-1 flex-col gap-0.5">
					<span className={cn("truncate text-sm", isUnread && "font-semibold")}>
						{title}
						{isUnread && (
							<span className="sr-only">
								{", "}
								{t({ message: "unread", context: "threads" })}
							</span>
						)}
					</span>
					{line && (
						<span
							className={cn(
								"truncate text-xs",
								status === "needsYou"
									? "text-highlight"
									: "text-muted-foreground",
							)}
						>
							{line}
						</span>
					)}
				</span>
				<Icon
					aria-hidden="true"
					className="size-3.5 shrink-0 text-muted-foreground"
				/>
				<time
					dateTime={thread.lastActiveAt}
					title={formatDateTime(at)}
					className="min-w-7 shrink-0 text-right text-muted-foreground text-xs tabular-nums"
				>
					{formatCompactRelativeTime(at, now)}
				</time>
			</button>
		</li>
	);
}
