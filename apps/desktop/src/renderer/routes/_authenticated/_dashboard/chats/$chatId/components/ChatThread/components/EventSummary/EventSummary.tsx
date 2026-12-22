import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { ChatState, Message } from "@superset/chats-core";
import { formatClockTime } from "@superset/i18n/format";
import { useFormat } from "@superset/i18n/react";
import { useEffect, useRef, useState } from "react";
import { DevFace } from "renderer/routes/_authenticated/_dashboard/chats/components/DevFace";
import { useEventSourceLabel } from "../../hooks/useEventSourceLabel";
import type { EventStretch } from "../../utils/eventStretches";
import { EventCard } from "../EventCard";

/** How many told events the summary names before "and N more". */
const TOLD_TITLES = 2;

interface EventSummaryProps {
	state: ChatState;
	stretch: EventStretch;
	highlightedId?: string | null;
	onTalk: (message: Message) => void;
}

/**
 * A run of a Dev's events as one row: how many came in and from where, what the Dev did with them, and the events it
 * told the chat about as their own cards, since each needs a person. "Show all" opens every card in place, and so does
 * a jump to an event that is folded away.
 */
export function EventSummary({
	state,
	stretch,
	highlightedId = null,
	onTalk,
}: EventSummaryProps) {
	const { t } = useLingui();
	const { formatNumber, formatList } = useFormat();
	const sourceLabel = useEventSourceLabel();
	const [open, setOpen] = useState(false);
	const cards = useRef<HTMLDivElement>(null);
	const jumpedToId = stretch.events.some(({ id }) => id === highlightedId)
		? highlightedId
		: null;
	useEffect(() => {
		if (jumpedToId) setOpen(true);
	}, [jumpedToId]);
	useEffect(() => {
		if (!open || !jumpedToId) return;
		cards.current
			?.querySelector(`[data-message-id="${CSS.escape(jumpedToId)}"]`)
			?.scrollIntoView({ block: "center" });
	}, [open, jumpedToId]);
	const { counts } = stretch;
	const devName = state.devs[stretch.devId]?.name ?? t({ message: "Dev" });

	const sources = formatList(
		counts.bySource.map(({ source, count }) => {
			const n = formatNumber(count);
			const from = sourceLabel(source);
			return t({ message: `${n} from ${from}` });
		}),
	);
	const toldCount = counts.told.length;
	const more = toldCount - TOLD_TITLES;
	const toldTitles = formatList([
		...counts.told
			.slice(0, TOLD_TITLES)
			.map((message) => message.event?.title ?? message.text),
		...(more > 0
			? [t({ message: plural(more, { one: "# more", other: "# more" }) })]
			: []),
	]);
	const lines = [
		t({
			message: plural(counts.total, {
				one: `# event came in: ${sources}.`,
				other: `# events came in: ${sources}.`,
			}),
		}),
		toldCount > 0 &&
			t({
				message: plural(toldCount, {
					one: `Told you about #: ${toldTitles}.`,
					other: `Told you about #: ${toldTitles}.`,
				}),
			}),
		counts.did > 0 &&
			t({
				message: plural(counts.did, {
					one: "Handled # on its own.",
					other: "Handled # on its own.",
				}),
			}),
		counts.skipped > 0 &&
			t({
				message: plural(counts.skipped, {
					one: "# needed nothing.",
					other: "# needed nothing.",
				}),
			}),
		counts.failed > 0 &&
			t({
				message: plural(counts.failed, {
					one: "# could not finish.",
					other: "# could not finish.",
				}),
			}),
		counts.working > 0 &&
			t({
				message: plural(counts.working, {
					one: "# still running.",
					other: "# still running.",
				}),
			}),
	].filter((line): line is string => !!line);
	const from = formatClockTime(new Date(counts.from));
	const to = formatClockTime(new Date(counts.to));
	const shownCards = open ? stretch.events : counts.told;

	return (
		<div ref={cards} data-event-stretch={stretch.key}>
			<div className="flex px-4 pt-2.5">
				<div className="mr-2 flex w-6 shrink-0 items-start pt-5">
					<DevFace devId={stretch.devId} size={24} />
				</div>
				<div className="flex w-[min(480px,70%)] min-w-0 flex-col items-start">
					<div className="mb-0.5 flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
						<span>{devName}</span>
						<span className="tabular-nums">
							{from === to ? from : `${from} – ${to}`}
						</span>
					</div>
					<div className="flex w-full min-w-0 flex-col gap-0.5 rounded-2xl border border-dashed border-border px-3.5 py-2.5 text-sm text-muted-foreground">
						{lines.map((line) => (
							<p key={line} className="break-words">
								{line}
							</p>
						))}
						<button
							type="button"
							aria-expanded={open}
							onClick={() => setOpen(!open)}
							className="mt-1 self-start rounded-md px-1.5 py-0.5 -ml-1.5 text-xs font-medium text-foreground hover:bg-fill-hover"
						>
							{open
								? t({ message: "Hide events" })
								: t({
										message: plural(counts.total, {
											one: "Show all # events",
											other: "Show all # events",
										}),
									})}
						</button>
					</div>
				</div>
			</div>
			{shownCards.map((message) => (
				<EventCard
					key={message.id}
					state={state}
					message={message}
					isHighlighted={message.id === highlightedId}
					onTalk={onTalk}
				/>
			))}
		</div>
	);
}
