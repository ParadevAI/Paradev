import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { ChatState, Message } from "@superset/chats-core";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { LuChevronRight, LuZap } from "react-icons/lu";
import type { MessageHighlight } from "../../../ChatScreen/hooks/useMessageJump";
import { EventListPopover } from "../../../EventListPopover";
import type { EventStretch } from "../../utils/eventStretches";

interface EventLineProps {
	state: ChatState;
	stretch: EventStretch;
	isGroup: boolean;
	now: Date;
	highlight?: MessageHighlight | null;
	onTalk: (message: Message) => void;
}

export function EventLine({
	state,
	stretch,
	isGroup,
	now,
	highlight = null,
	onTalk,
}: EventLineProps) {
	const { t } = useLingui();
	const [isOpen, setOpen] = useState(false);
	const [lastHighlight, setLastHighlight] = useState<MessageHighlight | null>(
		null,
	);
	const isHighlighted = stretch.events.some(({ id }) => id === highlight?.id);
	if (highlight !== lastHighlight) {
		setLastHighlight(highlight);
		if (isHighlighted) setOpen(true);
	}
	const { total, handled, working, failed } = stretch.counts;
	const facts = [
		handled > 0 &&
			t({
				message: plural(handled, { one: "# handled", other: "# handled" }),
			}),
		working > 0 &&
			t({
				message: plural(working, { one: "# running", other: "# running" }),
			}),
		failed > 0 &&
			t({ message: plural(failed, { one: "# failed", other: "# failed" }) }),
	].filter((fact): fact is string => !!fact);
	const devName = isGroup ? state.devs[stretch.devId]?.name : undefined;
	return (
		<div
			data-message-id={isHighlighted ? highlight?.id : undefined}
			className="flex justify-center px-4 py-1.5"
		>
			<EventListPopover
				state={state}
				events={stretch.events}
				now={now}
				named={false}
				highlightedId={highlight?.id}
				onTalk={onTalk}
				open={isOpen}
				onOpenChange={setOpen}
			>
				<button
					type="button"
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
			</EventListPopover>
		</div>
	);
}
