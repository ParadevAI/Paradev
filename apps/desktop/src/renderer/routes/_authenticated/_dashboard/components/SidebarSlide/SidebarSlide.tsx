import { TabVisibilityContext } from "@superset/panes";
import { cn } from "@superset/ui/utils";
import { useEffect, useMemo, useRef, useState } from "react";

export type SidebarSlideMode = "closed" | "open" | "expanded";

interface SidebarSlideProps {
	mode: SidebarSlideMode;
	width: number;
	onLayoutFrame?: () => void;
	keepMounted?: boolean;
	alwaysMounted?: boolean;
	durationMs?: number;
	edge?: "left" | "right";
	children: (fill: boolean) => React.ReactNode;
}

export function SidebarSlide({
	mode,
	width,
	onLayoutFrame,
	keepMounted = false,
	alwaysMounted = false,
	durationMs = 300,
	edge = "right",
	children,
}: SidebarSlideProps) {
	const [settled, setSettled] = useState<SidebarSlideMode>(mode);
	const [move, setMove] = useState<{
		from: SidebarSlideMode;
		to: SidebarSlideMode;
		/** Where a move that reverses another one starts: the width on screen. */
		fromWidth: number | undefined;
		/** Where a slide that reverses another one starts: the offset on screen. */
		fromOffset: number | undefined;
	} | null>(null);
	const [armed, setArmed] = useState(false);
	const [hasOpened, setHasOpened] = useState(mode !== "closed");
	const headingRef = useRef(mode);
	const slideRef = useRef<HTMLDivElement>(null);
	const layerRef = useRef<HTMLDivElement>(null);
	const movingRef = useRef(false);
	const onLayoutFrameRef = useRef(onLayoutFrame);
	onLayoutFrameRef.current = onLayoutFrame;

	useEffect(() => {
		const from = headingRef.current;
		if (from === mode) return;
		headingRef.current = mode;
		const fromWidth = movingRef.current
			? slideRef.current?.getBoundingClientRect().width
			: undefined;
		const fromOffset = movingRef.current
			? measureOffset(slideRef.current, layerRef.current, edge)
			: undefined;
		movingRef.current = true;
		if (mode !== "closed") setHasOpened(true);
		setMove({ from, to: mode, fromWidth, fromOffset });
		setArmed(false);
		let timer: ReturnType<typeof setTimeout> | undefined;
		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() => {
				setArmed(true);
				timer = setTimeout(() => {
					cancelAnimationFrame(layoutFrame);
					movingRef.current = false;
					setSettled(mode);
					setMove(null);
				}, durationMs);
			});
		});
		let layoutFrame = requestAnimationFrame(function follow() {
			onLayoutFrameRef.current?.();
			layoutFrame = requestAnimationFrame(follow);
		});
		return () => {
			cancelAnimationFrame(frame);
			cancelAnimationFrame(layoutFrame);
			clearTimeout(timer);
		};
	}, [mode, durationMs, edge]);

	useEffect(() => {
		if (!move) onLayoutFrameRef.current?.();
	}, [move]);

	const fill = move
		? move.from === "expanded" || move.to === "expanded"
		: settled === "expanded";
	const content = useMemo(() => children(fill), [children, fill]);

	if (!alwaysMounted && !hasOpened) return null;
	if (!alwaysMounted && !keepMounted && !move && settled === "closed")
		return null;

	// Settled open lays the panel out in flow so a drag-resize sizes everything
	// from the panel itself. The element tree stays the same in every mode, so
	// switching never remounts the panes.
	const inFlow = !move && settled === "open";
	const hidden = !move && settled === "closed";
	const slides =
		move !== null && move.from !== "expanded" && move.to !== "expanded";
	const widthOf = (m: SidebarSlideMode) =>
		m === "closed" ? 0 : m === "open" ? width : "100%";
	const offsetOf = (m: SidebarSlideMode) => (m === "closed" ? width : 0);
	const panelWidth = slides
		? 0
		: move
			? armed
				? widthOf(move.to)
				: (move.fromWidth ?? widthOf(move.from))
			: widthOf(settled);
	const offset = move
		? armed
			? offsetOf(move.to)
			: (move.fromOffset ?? offsetOf(move.from))
		: 0;
	const contentWidth = fill ? "100%" : width;
	const duration = move && armed ? `${durationMs}ms` : "0ms";

	return (
		<div
			ref={slideRef}
			data-sidebar-slide=""
			className="relative flex h-full shrink-0 ease-[ease] motion-reduce:transition-none"
			style={{
				width: inFlow ? undefined : panelWidth,
				transitionProperty: "width",
				transitionDuration: slides ? "0ms" : duration,
				willChange: move && !slides ? "width" : undefined,
			}}
		>
			<div
				ref={layerRef}
				data-browser-layer={inFlow ? undefined : "raised"}
				className={cn(
					"overflow-hidden",
					inFlow
						? "flex h-full"
						: slides
							? cn(
									"absolute inset-y-0 z-30 ease-[ease] motion-reduce:transition-none",
									edge === "left" ? "left-0" : "right-0",
								)
							: "absolute inset-0 z-30",
				)}
				style={
					slides
						? {
								width,
								transform: `translateX(${edge === "left" ? -offset : offset}px)`,
								transitionProperty: "transform",
								transitionDuration: duration,
								willChange: "transform",
							}
						: undefined
				}
			>
				<div
					inert={hidden}
					className={cn(
						"flex",
						inFlow
							? "h-full"
							: cn(
									"absolute inset-y-0",
									edge === "left" ? "left-0" : "right-0",
								),
						hidden && "invisible",
					)}
					style={{
						width: inFlow ? undefined : contentWidth,
						contain: move ? "strict" : undefined,
					}}
				>
					<TabVisibilityContext.Provider value={!hidden}>
						{content}
					</TabVisibilityContext.Provider>
				</div>
			</div>
		</div>
	);
}

function measureOffset(
	slide: HTMLElement | null,
	layer: HTMLElement | null,
	edge: "left" | "right",
): number | undefined {
	if (!slide || !layer) return undefined;
	const box = slide.getBoundingClientRect();
	const shown = layer.getBoundingClientRect();
	return edge === "left" ? box.left - shown.left : shown.right - box.right;
}
