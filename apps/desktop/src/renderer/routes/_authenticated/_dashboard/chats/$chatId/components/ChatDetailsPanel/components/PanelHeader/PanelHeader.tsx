import { useLingui } from "@lingui/react/macro";
import type { Chat } from "@superset/chats-core";
import type { ReactNode } from "react";
import { LuChevronRight, LuX } from "react-icons/lu";
import { ChatFace } from "../../../../../components/ChatFace";

interface PanelHeaderProps {
	chat: Chat;
	title: string;
	pageTitle: string;
	/** Shown at the right, before close. */
	filter?: ReactNode;
	onHome: () => void;
	onClose: () => void;
}

/** The compact header over a page of the side panel: the chat, which leads back to the home, then the page. */
export function PanelHeader({
	chat,
	title,
	pageTitle,
	filter,
	onHome,
	onClose,
}: PanelHeaderProps) {
	const { t } = useLingui();
	return (
		<header className="flex h-12 shrink-0 items-center gap-1 pr-3 pl-2.5">
			<nav
				aria-label={t({ message: "Breadcrumb" })}
				className="flex min-w-0 flex-1 items-center text-sm"
			>
				<button
					type="button"
					onClick={onHome}
					className="flex h-7 min-w-8 max-w-40 shrink-[100] items-center gap-2 rounded-md px-1.5 text-muted-foreground hover:bg-fill-hover hover:text-foreground"
				>
					<ChatFace chat={chat} size={18} className="shrink-0" />
					<span className="truncate">{title}</span>
				</button>
				<LuChevronRight
					aria-hidden="true"
					className="mx-0.5 size-3.5 shrink-0 text-muted-foreground"
				/>
				<span
					aria-current="page"
					className="min-w-0 truncate px-1.5 font-medium"
				>
					{pageTitle}
				</span>
			</nav>
			{filter}
			<button
				type="button"
				aria-label={t({ message: "Close" })}
				onClick={onClose}
				className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground"
			>
				<LuX className="size-4" />
			</button>
		</header>
	);
}
