import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import {
	type ChatState,
	findThread,
	type Message,
	threadIdOfMessage,
	threadStatus,
} from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { LuChevronRight, LuZap } from "react-icons/lu";
import type { MessageHighlight } from "../../../../hooks/useMessageJump";
import {
	TOGGLES_THREAD_LIST,
	usePreview,
} from "../../../../providers/WorkspacePreviewProvider";
import { EventListPopover } from "../../../EventListPopover";
import { type EventStretch, eventCounts } from "../../utils/eventStretches";

interface EventLineProps {
	state: ChatState;
	stretch: EventStretch;
	isGroup: boolean;
	/** The line is in the thread of its events, not in the main conversation. */
	isInThread?: boolean;
	now: Date;
	highlight?: MessageHighlight | null;
	onTalk: (message: Message) => void;
}

/** The events of a stretch in one line. It opens the chat's threads, or its own list in a thread or where events have none. */
export function EventLine({
	state,
	stretch,
	isGroup,
	isInThread = false,
	now,
	highlight = null,
	onTalk,
}: EventLineProps) {
	const { t } = useLingui();
	const { openThread, toggleThreadList } = usePreview() ?? {};
	const opensThreads =
		!isInThread &&
		!!toggleThreadList &&
		stretch.events.every((message) => threadIdOfMessage(state, message));
	const [isOpen, setOpen] = useState(false);
	const [lastHighlight, setLastHighlight] = useState<MessageHighlight | null>(
		null,
	);
	const isHighlighted = stretch.events.some(({ id }) => id === highlight?.id);
	if (highlight !== lastHighlight) {
		setLastHighlight(highlight);
		if (isHighlighted) setOpen(true);
	}
	const { total, handled, working, waiting, failed } = eventCounts(
		stretch.events,
		(message) => {
			const threadId = threadIdOfMessage(state, message);
			const thread = threadId && findThread(state, threadId);
			return thread ? threadStatus(state, thread) : null;
		},
	);
	const facts = [
		handled > 0 &&
			t({
				message: plural(handled, { one: "# handled", other: "# handled" }),
			}),
		working > 0 &&
			t({
				message: plural(working, { one: "# running", other: "# running" }),
			}),
		waiting > 0 &&
			t({
				message: plural(waiting, { one: "# waiting", other: "# waiting" }),
			}),
		failed > 0 &&
			t({ message: plural(failed, { one: "# failed", other: "# failed" }) }),
	].filter((fact): fact is string => !!fact);
	const devName = isGroup ? state.devs[stretch.devId]?.name : undefined;
	const line = (
		<button
			type="button"
			aria-haspopup="dialog"
			{...(opensThreads
				? { onClick: toggleThreadList, [TOGGLES_THREAD_LIST]: "" }
				: {})}
			className={cn(
				"flex min-w-0 items-center gap-1.5 rounded-md px-2 py-1 text-muted-foreground text-xs hover:bg-fill-hover data-[state=open]:bg-fill-hover",
				isHighlighted && "bg-highlight/50",
			)}
		>
			<LuZap aria-hidden="true" className="size-3 shrink-0" />
			<span className="min-w-0">
				{devName && `${devName} · `}
				<span className="font-medium text-foreground/85">
					{t({
						message: plural(total, { one: "# event", other: "# events" }),
					})}
				</span>
				{facts.map((fact) => ` · ${fact}`)}
			</span>
			<LuChevronRight aria-hidden="true" className="size-3 shrink-0" />
		</button>
	);
	return (
		<div
			data-message-id={isHighlighted ? highlight?.id : undefined}
			className="flex justify-center px-4 py-1.5"
		>
			{opensThreads ? (
				line
			) : (
				<EventListPopover
					state={state}
					events={stretch.events}
					now={now}
					named={false}
					highlightedId={highlight?.id}
					onTalk={onTalk}
					onOpenThread={isInThread ? undefined : openThread}
					open={isOpen}
					onOpenChange={setOpen}
				>
					{line}
				</EventListPopover>
			)}
		</div>
	);
}
