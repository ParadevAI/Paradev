import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { Chat, ChatState, Message } from "@superset/chats-core";
import { useFormat } from "@superset/i18n/react";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import {
	HEADER_ICON_BUTTON_CLASS,
	HEADER_ICON_STROKE_WIDTH,
	headerTabClassName,
} from "@superset/ui/lib/header-controls";
import { OverflowFadeText } from "@superset/ui/overflow-fade-text";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { LuLoaderCircle, LuPanelRight } from "react-icons/lu";
import { HotkeyTooltip, useHotkey } from "renderer/hotkeys";
import { ChatFace } from "renderer/routes/_authenticated/_dashboard/chats/components/ChatFace";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { EventListPopover } from "../../../EventListPopover";

interface ChatHeaderProps {
	state: ChatState;
	chat: Chat;
	title: string;
	events: Message[];
	now: Date;
	onTalk: (message: Message) => void;
	isPanelOpen: boolean;
	onTogglePanel: () => void;
}

export function ChatHeader({
	state,
	chat,
	title,
	events,
	now,
	onTalk,
	isPanelOpen,
	onTogglePanel,
}: ChatHeaderProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const [isListOpen, setListOpen] = useState(false);
	useHotkey("TOGGLE_SIDEBAR", onTogglePanel);
	const running = events.filter((message) => !message.eventStatus).length;
	return (
		<PageHeader contentClassName="gap-0 pl-1.5 pr-2">
			<div className="flex min-w-0 max-w-[200px] items-center px-0.5">
				<h1
					title={title}
					className={cn(headerTabClassName(true), "min-w-0 gap-1.5 px-2.5")}
				>
					<ChatFace chat={chat} size={16} className="shrink-0" />
					<OverflowFadeText>{title}</OverflowFadeText>
				</h1>
			</div>
			<div className="drag h-full min-w-2 flex-1" />
			<div className="flex shrink-0 items-center gap-1">
				{(running > 0 || isListOpen) && (
					<EventListPopover
						state={state}
						events={events}
						now={now}
						named={chat.kind === "group"}
						onTalk={onTalk}
						open={isListOpen}
						onOpenChange={setListOpen}
						align="end"
					>
						<button
							type="button"
							aria-label={t({
								message: plural(running, {
									one: "# event running",
									other: "# events running",
								}),
							})}
							className={cn(
								headerTabClassName(isListOpen),
								"no-drag gap-1.5 px-2",
							)}
						>
							{running > 0 && (
								<SpinningIcon
									icon={LuLoaderCircle}
									className="size-3.5 animate-spin"
								/>
							)}
							<span className="tabular-nums">{formatNumber(running)}</span>
						</button>
					</EventListPopover>
				)}
				{!isPanelOpen && (
					<HotkeyTooltip id="TOGGLE_SIDEBAR">
						<button
							type="button"
							aria-label={t({ message: "Chat details" })}
							onClick={onTogglePanel}
							className={cn(HEADER_ICON_BUTTON_CLASS, "no-drag")}
						>
							<LuPanelRight
								className="size-4"
								strokeWidth={HEADER_ICON_STROKE_WIDTH}
							/>
						</button>
					</HotkeyTooltip>
				)}
			</div>
		</PageHeader>
	);
}
