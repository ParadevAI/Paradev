import type { Chat, ChatState } from "@superset/chats-core";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import type { ThreadTabItem } from "../../hooks/useThreadTabItems";
import { ChatDetailsButton } from "../ChatDetailsButton";
import { ThreadListButton } from "./components/ThreadListButton";
import { ThreadTabs } from "./components/ThreadTabs";

interface ThreadsHeaderProps {
	state: ChatState;
	chat: Chat;
	title: string;
	/** Unread messages of the main conversation, while a thread is in front of it. */
	unread: number;
	tabs: ThreadTabItem[];
	/** Null for the main conversation. */
	activeTab: string | null;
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
}: ThreadsHeaderProps) {
	return (
		<PageHeader contentClassName="gap-0 pl-1.5 pr-2">
			<ThreadTabs
				chat={chat}
				title={title}
				unread={unread}
				tabs={tabs}
				active={activeTab}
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
				<ChatDetailsButton
					isPanelOpen={isPanelOpen}
					onTogglePanel={onTogglePanel}
				/>
			</div>
		</PageHeader>
	);
}
