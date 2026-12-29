import type { Chat, ChatState } from "@superset/chats-core";
import type { ComponentProps } from "react";
import { RightSidebarToggle } from "renderer/routes/_authenticated/_dashboard/components/RightSidebarToggle";
import type { ThreadTabItem } from "../../hooks/useThreadTabItems";
import { ChatHeaderBar } from "../ChatHeaderBar";
import { ThreadListButton } from "./components/ThreadListButton";
import { ThreadTabs } from "./components/ThreadTabs";

interface ThreadsHeaderProps
	extends Pick<ComponentProps<typeof ChatHeaderBar>, "isCovered"> {
	state: ChatState;
	chat: Chat;
	title: string;
	/** Unread messages of the main conversation, while a thread is in front of it. */
	unread: number;
	tabs: ThreadTabItem[];
	/** Null for the main conversation. */
	activeTab: string | null;
	/** The keyboard is in the side panel. */
	isDimmed: boolean;
	onShowTab: (tab: string | null) => void;
	onCloseTab: (tab: string) => void;
	onNewThread: () => void;
	now: Date;
	onOpenThread: (threadId: string) => void;
	onLoadThread: (threadId: string) => Promise<void>;
	onLoadMoreThreads: () => Promise<void>;
	isListOpen: boolean;
	onListOpenChange: (isOpen: boolean) => void;
	isPanelOpen: boolean;
	onTogglePanel: () => void;
}

/** A chat's header: its main conversation and open threads as tabs, and the threads at work. */
export function ThreadsHeader({
	state,
	chat,
	title,
	unread,
	tabs,
	activeTab,
	isDimmed,
	onShowTab,
	onCloseTab,
	onNewThread,
	now,
	onOpenThread,
	onLoadThread,
	onLoadMoreThreads,
	isListOpen,
	onListOpenChange,
	isPanelOpen,
	onTogglePanel,
	isCovered,
}: ThreadsHeaderProps) {
	return (
		<ChatHeaderBar isCovered={isCovered} reservesWindowControls={!isPanelOpen}>
			<ThreadTabs
				chat={chat}
				title={title}
				unread={unread}
				tabs={tabs}
				active={activeTab}
				isDimmed={isDimmed}
				onShow={onShowTab}
				onClose={onCloseTab}
				onNew={onNewThread}
			/>
			<div className="drag h-full min-w-2 flex-1" />
			<div className="flex shrink-0 items-center gap-1">
				<ThreadListButton
					state={state}
					chat={chat}
					now={now}
					onOpen={onOpenThread}
					onLoad={onLoadThread}
					onLoadMore={onLoadMoreThreads}
					isOpen={isListOpen}
					onOpenChange={onListOpenChange}
				/>
				{!isPanelOpen && (
					<RightSidebarToggle compact isOpen={false} onToggle={onTogglePanel} />
				)}
			</div>
		</ChatHeaderBar>
	);
}
