import { cn } from "@superset/ui/utils";
import {
	type ComponentProps,
	type ReactNode,
	type RefObject,
	useState,
} from "react";
import { useBareContentCard } from "renderer/routes/_authenticated/_dashboard/components/ContentCard/hooks/useBareContentCard";
import { RoundedClip } from "renderer/routes/_authenticated/_dashboard/components/RoundedClip";
import { WorkspaceSplitLayout } from "renderer/routes/_authenticated/_dashboard/components/WorkspaceSplitLayout";
import { useIsInTitleBarShell } from "renderer/routes/_authenticated/_dashboard/providers/TitleBarSlotsProvider";
import { useWorkspaceSidebarStore } from "renderer/stores/workspace-sidebar-state";
import {
	DEFAULT_SIDE_PANEL_WIDTH,
	MIN_SIDE_PANEL_WIDTH,
	useChatSidePanelStore,
} from "../../stores/chatSidePanelStore";

const defaultWidth = () => DEFAULT_SIDE_PANEL_WIDTH;

interface ChatSplitLayoutProps
	extends Pick<
		ComponentProps<typeof WorkspaceSplitLayout>,
		"mode" | "activeAreaRef" | "onActiveAreaChange" | "side"
	> {
	chatRef?: RefObject<HTMLDivElement | null>;
	children: ReactNode;
}

/** The conversation and, beside it, the side panel, each on its own card as in a workspace. */
export function ChatSplitLayout({
	chatRef,
	children,
	...layout
}: ChatSplitLayoutProps) {
	useBareContentCard();
	const isInShell = useIsInTitleBarShell();
	const isSidebarCollapsed = useWorkspaceSidebarStore((state) =>
		state.isCollapsed(),
	);
	const width = useChatSidePanelStore((store) => store.width);
	const setWidth = useChatSidePanelStore((store) => store.setWidth);
	const [isResizing, setResizing] = useState(false);
	return (
		<WorkspaceSplitLayout
			{...layout}
			width={width}
			minWidth={MIN_SIDE_PANEL_WIDTH}
			maxWidth={Number.POSITIVE_INFINITY}
			defaultWidth={defaultWidth}
			// A small window squeezes the panel below its least width; that is not the person's choice to keep.
			onWidthChange={(next) => {
				if (next >= MIN_SIDE_PANEL_WIDTH) setWidth(next);
			}}
			onResizingChange={setResizing}
			keepMounted={false}
			sidePanelClassName={cn(
				isInShell && "border-l-0 pl-1.5",
				// An iframe under the pointer keeps the mouse events of the drag.
				isResizing && "[&_iframe]:pointer-events-none",
			)}
		>
			<div
				ref={chatRef}
				data-pane-area="center"
				className={cn(
					"relative flex min-h-0 min-w-0 flex-1",
					isInShell && "rounded-r-[10px] border border-border bg-background",
					isInShell && isSidebarCollapsed && "rounded-l-[10px]",
				)}
			>
				<RoundedClip
					squareLeft={isInShell && !isSidebarCollapsed}
					radiusClassName={isInShell ? "rounded-[9px]" : ""}
					className="flex-col"
				>
					{children}
				</RoundedClip>
			</div>
		</WorkspaceSplitLayout>
	);
}
