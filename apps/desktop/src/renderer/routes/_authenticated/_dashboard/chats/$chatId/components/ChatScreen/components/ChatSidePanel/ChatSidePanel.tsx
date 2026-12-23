import { cn } from "@superset/ui/utils";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { ResizablePanel } from "renderer/screens/main/components/ResizablePanel";
import {
	DEFAULT_SIDE_PANEL_WIDTH,
	MAX_SIDE_PANEL_WIDTH,
	MIN_SIDE_PANEL_WIDTH,
	useChatSidePanelStore,
} from "../../stores/chatSidePanelStore";

const MIN_CHAT_THREAD_WIDTH = 320;
const MIN_SQUEEZED_PANEL_WIDTH = 240;

interface ChatSidePanelProps {
	containerRef: RefObject<HTMLElement | null>;
	children: ReactNode;
}

export function ChatSidePanel({ containerRef, children }: ChatSidePanelProps) {
	const width = useChatSidePanelStore((store) => store.width);
	const setWidth = useChatSidePanelStore((store) => store.setWidth);
	const [isResizing, setIsResizing] = useState(false);
	const [containerWidth, setContainerWidth] = useState<number | null>(null);
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setContainerWidth(entry.contentRect.width);
		});
		observer.observe(container);
		return () => observer.disconnect();
	}, [containerRef]);
	const maxWidth =
		containerWidth === null
			? MAX_SIDE_PANEL_WIDTH
			: Math.min(
					MAX_SIDE_PANEL_WIDTH,
					Math.max(
						MIN_SQUEEZED_PANEL_WIDTH,
						containerWidth - MIN_CHAT_THREAD_WIDTH,
					),
				);
	const isSqueezed = maxWidth <= MIN_SIDE_PANEL_WIDTH;
	return (
		<ResizablePanel
			width={Math.min(width, maxWidth)}
			onWidthChange={(next) => {
				if (!isSqueezed) setWidth(next);
			}}
			onResizingChange={setIsResizing}
			commitOnRelease
			minWidth={isSqueezed ? maxWidth : MIN_SIDE_PANEL_WIDTH}
			maxWidth={maxWidth}
			handleSide="left"
			onDoubleClickHandle={() => setWidth(DEFAULT_SIDE_PANEL_WIDTH)}
			// An iframe under the pointer keeps the mouse events of the drag.
			className={cn(isResizing && "[&_iframe]:pointer-events-none")}
		>
			{children}
		</ResizablePanel>
	);
}
