import { useLingui } from "@lingui/react/macro";
import type { Chat } from "@superset/chats-core";
import {
	HEADER_ICON_BUTTON_CLASS,
	HEADER_ICON_STROKE_WIDTH,
} from "@superset/ui/lib/header-controls";
import { cn } from "@superset/ui/utils";
import { LuPlus } from "react-icons/lu";
import { HotkeyTooltip } from "renderer/hotkeys";
import { ChatFace } from "renderer/routes/_authenticated/_dashboard/chats/components/ChatFace";
import type { ThreadTabItem } from "../../../../hooks/useThreadTabItems";
import { ThreadTab } from "./components/ThreadTab";

interface ThreadTabsProps {
	chat: Chat;
	title: string;
	/** Unread messages of the main conversation. */
	unread: number;
	tabs: ThreadTabItem[];
	/** Null for the main conversation. */
	active: string | null;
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
	onShow,
	onClose,
	onNew,
}: ThreadTabsProps) {
	const { t } = useLingui();
	return (
		<>
			<nav
				aria-label={t({ message: "Threads" })}
				className="hide-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto overflow-y-hidden px-0.5"
			>
				<ThreadTab
					title={title}
					icon={<ChatFace chat={chat} size={16} className="shrink-0" />}
					isActive={active === null}
					mark={unread > 0 ? "unread" : null}
					onShow={() => onShow(null)}
				/>
				{tabs.map(({ id, title: name, icon: Icon, mark }) => (
					<ThreadTab
						key={id}
						title={name}
						icon={<Icon aria-hidden="true" className="size-3.5 shrink-0" />}
						isActive={active === id}
						mark={mark}
						onShow={() => onShow(id)}
						onClose={() => onClose(id)}
					/>
				))}
			</nav>
			<HotkeyTooltip id="NEW_GROUP">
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
