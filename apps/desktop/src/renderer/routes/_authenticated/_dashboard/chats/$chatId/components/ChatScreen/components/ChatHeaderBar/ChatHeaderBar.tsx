import { cn } from "@superset/ui/utils";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { useTitleBarMainSlot } from "renderer/routes/_authenticated/_dashboard/providers/TitleBarSlotsProvider";

interface ChatHeaderBarProps {
	/** The side panel covers the chat. */
	isCovered: boolean;
	/** False beside an open side panel, whose own row is then at the window's edge. */
	reservesWindowControls: boolean;
	children: ReactNode;
}

/** A chat's header: in the window's title bar, or above the conversation where there is none. */
export function ChatHeaderBar({
	isCovered,
	reservesWindowControls,
	children,
}: ChatHeaderBarProps) {
	const slot = useTitleBarMainSlot();
	if (slot === undefined)
		return (
			<PageHeader
				contentClassName="gap-0 pl-1.5 pr-2"
				reservesWindowControls={reservesWindowControls}
			>
				{children}
			</PageHeader>
		);
	return (
		slot &&
		createPortal(
			<header
				data-pane-area="center"
				inert={isCovered}
				className={cn(
					"flex h-full min-w-0 flex-1 items-center pr-2 pl-1.5",
					isCovered && "hidden",
				)}
			>
				{children}
			</header>,
			slot,
		)
	);
}
