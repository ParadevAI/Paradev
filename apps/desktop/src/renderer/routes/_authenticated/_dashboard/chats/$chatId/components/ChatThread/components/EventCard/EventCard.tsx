import { Trans, useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	type Message,
	renderMentions,
} from "@superset/chats-core";
import { formatClockTime, formatDateTime } from "@superset/i18n/format";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { cn } from "@superset/ui/utils";
import { LuReply } from "react-icons/lu";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { useEventStatus } from "../../../../hooks/useEventStatus";
import { useEventSourceLabel } from "../../hooks/useEventSourceLabel";

interface EventCardProps {
	state: ChatState;
	/** A message with `event`. */
	message: Message;
	isHighlighted?: boolean;
	/** Starts a reply to the event, with the composer's quote. */
	onTalk: (message: Message) => void;
}

/** A trigger's event that came to a Dev, and what the Dev did with it. */
export function EventCard({
	state,
	message,
	isHighlighted = false,
	onTalk,
}: EventCardProps) {
	const { t } = useLingui();
	const sourceLabel = useEventSourceLabel();
	const eventStatus = useEventStatus();
	const event = message.event;
	if (!event) return null;
	const devId = message.authorDevId ?? "";
	const devName = state.devs[devId]?.name ?? t({ message: "Dev" });
	const status = message.eventStatus ?? "working";
	const note = message.eventNote
		? renderMentions(
				message.eventNote,
				(ref) =>
					(ref.kind === "dev"
						? state.devs[ref.id]?.name
						: state.members[ref.id]?.name) ?? t({ message: "someone" }),
			)
		: null;
	const { label: statusLabel, dot } = eventStatus(status);
	const sentAt = new Date(message.at);

	return (
		<div data-message-id={message.id} className="flex px-4 pt-2.5">
			<div className="mr-2 flex w-6 shrink-0 items-start pt-5">
				<DevFace devId={devId} size={24} />
			</div>
			<div className="flex w-[min(480px,70%)] min-w-0 flex-col items-start">
				<div className="mb-0.5 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
					<span>{devName}</span>
					<Tooltip delayDuration={500}>
						<TooltipTrigger asChild>
							<span className="tabular-nums">{formatClockTime(sentAt)}</span>
						</TooltipTrigger>
						<TooltipContent>{formatDateTime(sentAt)}</TooltipContent>
					</Tooltip>
				</div>
				<div
					className={cn(
						"flex w-full min-w-0 flex-col gap-1 rounded-2xl border border-border bg-fill-selected/40 px-3.5 py-2.5 text-sm",
						isHighlighted && "ring-2 ring-highlight/50",
					)}
				>
					<div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
						<span
							role="img"
							aria-label={statusLabel}
							title={statusLabel}
							className={cn("size-2 shrink-0 rounded-full", dot)}
						/>
						<span className="min-w-0 flex-1 truncate">
							{sourceLabel(event.source)} · {event.automationName}
						</span>
						<button
							type="button"
							onClick={() => onTalk(message)}
							className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-foreground hover:bg-fill-hover"
						>
							<LuReply className="size-3" aria-hidden="true" />
							<Trans>Talk about this</Trans>
						</button>
					</div>
					{event.url ? (
						<a
							href={event.url}
							target="_blank"
							rel="noreferrer"
							title={event.url}
							className="font-medium break-words text-foreground underline-offset-2 hover:underline"
						>
							{event.title}
						</a>
					) : (
						<span className="font-medium break-words">{event.title}</span>
					)}
					{status === "working" ? (
						<span className="text-xs text-muted-foreground">
							<Trans>Working on it</Trans>
						</span>
					) : status === "failed" ? (
						<div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
							<span>
								<Trans>Could not finish</Trans>
							</span>
							{note && <span>{note}</span>}
						</div>
					) : (
						note && (
							<blockquote className="border-l-2 border-border pl-2 text-muted-foreground">
								{note}
							</blockquote>
						)
					)}
				</div>
			</div>
		</div>
	);
}
