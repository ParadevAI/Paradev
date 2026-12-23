import { useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	findThread,
	type Message,
	threadIdOfMessage,
	threadStatus,
} from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { LuZap } from "react-icons/lu";
import type { ThreadTarget } from "../../../../providers/WorkspacePreviewProvider";
import { triggerProvider } from "../../../../utils/describeTrigger";
import { EventRow } from "../../../EventRow";

const OPEN_OUTCOME: Record<string, "needsYou" | "waiting"> = {
	needsYou: "needsYou",
	waiting: "waiting",
};

export interface EventListProps {
	state: ChatState;
	events: Message[];
	now: Date;
	named: boolean;
	highlightedId?: string | null;
	onTalk: (message: Message) => void;
	/** Opens the thread that took an event, in place of the original. */
	onOpenThread?: (target: ThreadTarget) => void;
}

export function EventList({
	state,
	events,
	now,
	named,
	highlightedId = null,
	onTalk,
	onOpenThread,
}: EventListProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const newestFirst = events.toReversed();
	const threadIds = new Map(
		onOpenThread
			? events.flatMap((message) => {
					const threadId = threadIdOfMessage(state, message);
					return threadId ? [[message.id, threadId] as const] : [];
				})
			: [],
	);
	const statusOf = ({ id }: Message) => {
		const thread = findThread(state, threadIds.get(id) ?? "");
		return thread ? threadStatus(state, thread) : null;
	};
	const open = newestFirst.filter((message) => !message.eventStatus);
	const groups = [
		{
			key: "needsYou",
			label: t({ message: "Needs you" }),
			events: open.filter((message) => statusOf(message) === "needsYou"),
		},
		{
			key: "running",
			label: t({ message: "Running" }),
			events: open.filter((message) => !OPEN_OUTCOME[statusOf(message) ?? ""]),
		},
		{
			key: "waiting",
			label: t({ message: "Waiting", context: "threads" }),
			events: open.filter((message) => statusOf(message) === "waiting"),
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
						{group.events.map((message) => {
							const threadId = threadIds.get(message.id);
							return (
								<EventRow
									key={message.id}
									state={state}
									title={message.event?.title ?? message.text}
									outcome={
										message.eventStatus ?? OPEN_OUTCOME[group.key] ?? "working"
									}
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
									href={threadId ? null : message.event?.url}
									onOpen={
										threadId && onOpenThread
											? () => onOpenThread({ chatId: message.chatId, threadId })
											: undefined
									}
									onTalk={() => onTalk(message)}
									isHighlighted={message.id === highlightedId}
								/>
							);
						})}
					</ul>
				</section>
			))}
		</div>
	);
}
