import { useLingui } from "@lingui/react/macro";
import type { ChatState, Message } from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { LuZap } from "react-icons/lu";
import { triggerProvider } from "../../../../utils/describeTrigger";
import { EventRow } from "../../../EventRow";

export interface EventListProps {
	state: ChatState;
	events: Message[];
	now: Date;
	named: boolean;
	highlightedId?: string | null;
	onTalk: (message: Message) => void;
}

export function EventList({
	state,
	events,
	now,
	named,
	highlightedId = null,
	onTalk,
}: EventListProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const newestFirst = events.toReversed();
	const groups = [
		{
			key: "running",
			label: t({ message: "Running" }),
			events: newestFirst.filter((message) => !message.eventStatus),
		},
		{
			key: "done",
			label: t({ message: "Done", context: "events" }),
			events: newestFirst.filter((message) => message.eventStatus),
		},
	].filter((group) => group.events.length > 0);
	return (
		<div className="flex flex-col gap-3">
			{groups.map((group) => (
				<section key={group.key}>
					<h3 className="flex gap-1.5 px-2 pt-1 pb-1 font-medium text-muted-foreground text-xs">
						{group.label}
						<span className="font-normal tabular-nums">
							{formatNumber(group.events.length)}
						</span>
					</h3>
					<ul className="flex flex-col">
						{group.events.map((message) => (
							<EventRow
								key={message.id}
								state={state}
								title={message.event?.title ?? message.text}
								outcome={message.eventStatus ?? "working"}
								facts={[
									named
										? (state.devs[message.authorDevId ?? ""]?.name ?? null)
										: null,
									message.event?.automationName ?? null,
								]}
								note={message.eventNote ?? null}
								at={new Date(message.at)}
								now={now}
								icon={
									triggerProvider(message.event?.source ?? "")?.icon ?? LuZap
								}
								href={message.event?.url}
								onTalk={() => onTalk(message)}
								isHighlighted={message.id === highlightedId}
							/>
						))}
					</ul>
				</section>
			))}
		</div>
	);
}
