import {
	type MutableRefObject,
	type ReactNode,
	type SyntheticEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	SidebarSlide,
	type SidebarSlideMode,
	type SidebarSlideMove,
} from "renderer/routes/_authenticated/_dashboard/components/SidebarSlide";
import { ResizablePanel } from "renderer/screens/main/components/ResizablePanel";
import { clampSideWidth } from "./utils/clampSideWidth";

export type PaneArea = "center" | "right";

function paneAreaOf(element: Element | null): PaneArea | null {
	const area = element
		?.closest("[data-pane-area]")
		?.getAttribute("data-pane-area");
	return area === "center" || area === "right" ? area : null;
}

interface WorkspaceSplitLayoutProps {
	mode: SidebarSlideMode;
	activeAreaRef: MutableRefObject<PaneArea>;
	onActiveAreaChange?: (area: PaneArea) => void;
	width: number | undefined;
	minWidth: number;
	maxWidth: number;
	defaultWidth: (containerWidth: number) => number;
	onWidthChange: (width: number) => void;
	onResizingChange: (isResizing: boolean) => void;
	onMoveStart?: (move: SidebarSlideMove) => Promise<void> | undefined;
	onMoveEnd?: () => void;
	keepMounted: boolean;
	durationMs?: number;
	sidePanelClassName?: string;
	side: ReactNode;
	children: ReactNode;
}

export function WorkspaceSplitLayout({
	mode,
	activeAreaRef,
	onActiveAreaChange,
	width,
	minWidth,
	maxWidth,
	defaultWidth,
	onWidthChange,
	onResizingChange,
	onMoveStart,
	onMoveEnd,
	keepMounted,
	durationMs,
	sidePanelClassName,
	side,
	children,
}: WorkspaceSplitLayoutProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [containerWidth, setContainerWidth] = useState(0);
	useLayoutEffect(() => {
		const element = containerRef.current;
		if (!element) return;
		setContainerWidth(element.clientWidth);
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setContainerWidth(entry.contentRect.width);
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	const onActiveAreaChangeRef = useRef(onActiveAreaChange);
	onActiveAreaChangeRef.current = onActiveAreaChange;
	const setActiveArea = useCallback(
		(area: PaneArea | null) => {
			if (!area || activeAreaRef.current === area) return;
			activeAreaRef.current = area;
			onActiveAreaChangeRef.current?.(area);
		},
		[activeAreaRef],
	);
	useEffect(() => {
		const onWindowBlur = () =>
			setActiveArea(paneAreaOf(document.activeElement));
		window.addEventListener("blur", onWindowBlur);
		return () => window.removeEventListener("blur", onWindowBlur);
	}, [setActiveArea]);
	useEffect(() => {
		if (mode === "expanded") setActiveArea("right");
	}, [mode, setActiveArea]);
	const trackActiveArea = (event: SyntheticEvent) =>
		setActiveArea(paneAreaOf(event.target as Element));
	const clamped = clampSideWidth({
		width: width ?? defaultWidth(containerWidth),
		minWidth,
		maxWidth,
		containerWidth,
	});

	return (
		<div
			ref={containerRef}
			className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
			onPointerDownCapture={trackActiveArea}
			onFocusCapture={trackActiveArea}
		>
			<div
				inert={mode === "expanded"}
				className="flex min-h-0 min-w-0 flex-1 overflow-hidden"
			>
				{children}
			</div>
			<SidebarSlide
				mode={mode}
				width={clamped.width}
				onMoveStart={onMoveStart}
				onMoveEnd={onMoveEnd}
				keepMounted={keepMounted}
				durationMs={durationMs}
			>
				{(fill) => (
					<ResizablePanel
						disabled={fill}
						commitOnRelease
						width={clamped.width}
						onWidthChange={onWidthChange}
						onResizingChange={onResizingChange}
						minWidth={Math.min(minWidth, clamped.maxWidth)}
						maxWidth={clamped.maxWidth}
						handleSide="left"
						className={sidePanelClassName}
						onDoubleClickHandle={() =>
							onWidthChange(defaultWidth(containerWidth))
						}
					>
						{side}
					</ResizablePanel>
				)}
			</SidebarSlide>
		</div>
	);
}
