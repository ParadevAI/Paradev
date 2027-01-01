import { useLingui } from "@lingui/react/macro";
import type { Chat } from "@superset/chats-core";
import {
	HEADER_ICON_BUTTON_CLASS,
	HEADER_ICON_STROKE_WIDTH,
} from "@superset/ui/lib/header-controls";
import { OverflowFadeContainer } from "@superset/ui/overflow-fade-container";
import { cn } from "@superset/ui/utils";
import { useLayoutEffect, useRef } from "react";
import { LuPlus } from "react-icons/lu";
import { HotkeyTooltip } from "renderer/hotkeys";
import { ChatFace } from "renderer/routes/_authenticated/_dashboard/chats/components/ChatFace";
import { useNewThreadHotkey } from "../../../../hooks/useThreadShortcuts";
import type { ThreadTabItem } from "../../../../hooks/useThreadTabItems";
import { ThreadTab } from "./components/ThreadTab";
import { ThreadTabIcon } from "./components/ThreadTabIcon";

interface ThreadTabsProps {
	chat: Chat;
	title: string;
	/** Unread messages of the main conversation. */
	unread: number;
	tabs: ThreadTabItem[];
	/** Null for the main conversation. */
	active: string | null;
	/** The keyboard is in the side panel. */
	isDimmed: boolean;
	onShow: (tab: string | null) => void;
	onClose: (tab: string) => void;
	onNew: () => void;
}

export function ThreadTabs({
	chat,
	title,
	unread,
	tabs,
	active,
	isDimmed,
	onShow,
	onClose,
	onNew,
}: ThreadTabsProps) {
	const { t } = useLingui();
	const newThreadHotkey = useNewThreadHotkey();
	const row = useRef<HTMLDivElement>(null);
	const openTabs = tabs.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: another tab in front, or one more tab, can push the open one out of view
	useLayoutEffect(() => {
		const element = row.current;
		if (!element) return;
		const reveal = () =>
			element
				.querySelector("[data-open-tab]")
				?.scrollIntoView({ block: "nearest", inline: "nearest" });
		reveal();
		const observer = new ResizeObserver(reveal);
		observer.observe(element);
		return () => observer.disconnect();
	}, [active, openTabs]);
	const label = ({ title, status, isUnread }: ThreadTabItem) =>
		status === "needsYou"
			? t({ message: `${title}, needs you` })
			: isUnread
				? t({ message: `${title}, unread` })
				: status === "running"
					? t({ message: `${title}, running` })
					: status === "waiting"
						? t({ message: `${title}, waiting` })
						: title;
	return (
		<>
			<nav
				aria-label={t({ message: "Threads" })}
				className="flex h-full min-w-0 items-center"
			>
				<OverflowFadeContainer
					ref={row}
					observeChildren
					fadeEdges={["left", "right"]}
					className="hide-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto overflow-y-hidden px-0.5"
				>
					<ThreadTab
						title={title}
						label={unread > 0 ? t({ message: `${title}, unread` }) : title}
						icon={<ChatFace chat={chat} size={16} className="shrink-0" />}
						isActive={active === null}
						isDimmed={isDimmed}
						isUnread={unread > 0}
						onShow={() => onShow(null)}
					/>
					{tabs.map((tab) => (
						<ThreadTab
							key={tab.id}
							title={tab.title}
							label={label(tab)}
							icon={<ThreadTabIcon status={tab.status} icon={tab.icon} />}
							isActive={active === tab.id}
							isDimmed={isDimmed}
							isUnread={tab.isUnread}
							onShow={() => onShow(tab.id)}
							onClose={() => onClose(tab.id)}
						/>
					))}
				</OverflowFadeContainer>
			</nav>
			<HotkeyTooltip id={newThreadHotkey}>
				<button
					type="button"
					aria-label={t({ message: "New thread" })}
					onClick={onNew}
					className={cn(HEADER_ICON_BUTTON_CLASS, "no-drag ml-1")}
				>
					<LuPlus className="size-4" strokeWidth={HEADER_ICON_STROKE_WIDTH} />
				</button>
			</HotkeyTooltip>
		</>
	);
}
