import { useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	type EventStatus,
	renderMentions,
} from "@superset/chats-core";
import { formatDateTime } from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { useEffect, useRef } from "react";
import type { IconType } from "react-icons";
import { LuReply } from "react-icons/lu";
import { listTime } from "../../../utils/listTime";
import { useEventStatus } from "../../hooks/useEventStatus";

interface EventRowProps {
	state: ChatState;
	title: string;
	outcome: EventStatus | "working";
	facts: (string | null)[];
	note: string | null;
	at: Date;
	now: Date;
	icon?: IconType;
	/** The original, in its app. It wins over `onOpen`. */
	href?: string | null;
	onOpen?: () => void;
	onTalk?: () => void;
	isHighlighted?: boolean;
}

export function EventRow({
	state,
	title,
	outcome,
	facts,
	note,
	at,
	now,
	icon: Icon,
	href,
	onOpen,
	onTalk,
	isHighlighted = false,
}: EventRowProps) {
	const { t } = useLingui();
	const row = useRef<HTMLLIElement>(null);
	useEffect(() => {
		if (!isHighlighted) return;
		// A popover gets its height limit after the row mounts.
		const frame = requestAnimationFrame(() =>
			row.current?.scrollIntoView({ block: "nearest" }),
		);
		return () => cancelAnimationFrame(frame);
	}, [isHighlighted]);
	const eventStatus = useEventStatus();
	const { label, dot } = eventStatus(outcome);
	const said =
		note &&
		renderMentions(
			note,
			(ref) =>
				(ref.kind === "dev"
					? state.devs[ref.id]?.name
					: state.members[ref.id]?.name) ?? t({ message: "someone" }),
		);
	const line = [label, ...facts, said].filter(Boolean).join(" · ");
	const content = (
		<>
			<span className="line-clamp-2 break-words text-sm">{title}</span>
			<span
				title={line}
				className="line-clamp-2 break-words text-muted-foreground text-xs"
			>
				{line}
			</span>
		</>
	);
	const text = "flex min-w-0 flex-1 flex-col gap-0.5 text-left";
	return (
		<li
			ref={row}
			className={cn(
				"group flex items-start gap-2.5 rounded-lg px-2 py-1.5",
				(href || onOpen) && "hover:bg-fill-hover",
				isHighlighted && "bg-highlight/20",
			)}
		>
			<span
				aria-hidden="true"
				className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot)}
			/>
			{href ? (
				<a href={href} target="_blank" rel="noreferrer" className={text}>
					{content}
				</a>
			) : onOpen ? (
				<button type="button" onClick={onOpen} className={text}>
					{content}
				</button>
			) : (
				<div className={text}>{content}</div>
			)}
			{onTalk && (
				<button
					type="button"
					aria-label={t({ message: `Talk about ${title}` })}
					title={t({ message: "Talk about this" })}
					onClick={onTalk}
					className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-fill-selected hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
				>
					<LuReply className="size-3.5" />
				</button>
			)}
			{Icon && (
				<Icon
					aria-hidden="true"
					className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
				/>
			)}
			<time
				dateTime={at.toISOString()}
				title={formatDateTime(at)}
				className="shrink-0 text-muted-foreground text-xs tabular-nums leading-5"
			>
				{listTime(at, now)}
			</time>
		</li>
	);
}
