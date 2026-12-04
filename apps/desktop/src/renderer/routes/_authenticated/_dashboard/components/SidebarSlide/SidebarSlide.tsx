import { TabVisibilityContext } from "@superset/panes";
import { cn } from "@superset/ui/utils";
import {
	type MutableRefObject,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type Follower,
	holdFollowers,
	locateFollowers,
	moveFollowers,
	planFollowers,
	releaseFollowers,
} from "./utils/followers";

export type SidebarSlideMode = "closed" | "open" | "expanded";

export interface SidebarSlideMove {
	/** The layer that moves, or null while it is not rendered. */
	panel: HTMLElement | null;
	/** The screen area the panel moves through. */
	path: { top: number; left: number; width: number; height: number };
}

const MAX_HOLD_MS = 300;
const SETTLE_SLACK_MS = 100;

interface SidebarSlideProps {
	mode: SidebarSlideMode;
	width: number;
	/** Runs before each move. The move waits for it, up to MAX_HOLD_MS. */
	onMoveStart?: (move: SidebarSlideMove) => Promise<void> | undefined;
	/** Runs once the panel is at rest after the moves that onMoveStart saw. */
	onMoveEnd?: () => void;
	keepMounted?: boolean;
	alwaysMounted?: boolean;
	durationMs?: number;
	edge?: "left" | "right";
	children: (fill: boolean) => React.ReactNode;
}

export function SidebarSlide({
	mode,
	width,
	onMoveStart,
	onMoveEnd,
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
	const holdingRef = useRef(false);
	const widthRef = useRef(width);
	widthRef.current = width;
	const onMoveStartRef = useRef(onMoveStart);
	onMoveStartRef.current = onMoveStart;
	const onMoveEndRef = useRef(onMoveEnd);
	onMoveEndRef.current = onMoveEnd;
	const settleRef = useRef<(() => void) | null>(null);
	const startLeftsRef = useRef(new Map<HTMLElement, number>());
	const followersRef = useRef<Follower[]>([]);

	useEffect(() => {
		const from = headingRef.current;
		if (from === mode && !movingRef.current) {
			// A move that waited on its hold was called off before it started.
			endHold(holdingRef, onMoveEndRef);
			return;
		}
		let cancelled = false;
		let frame = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const start = () => {
			if (cancelled) return;
			headingRef.current = mode;
			const fromWidth = movingRef.current
				? slideRef.current?.getBoundingClientRect().width
				: undefined;
			const fromOffset = movingRef.current
				? measureOffset(slideRef.current, layerRef.current, edge)
				: undefined;
			movingRef.current = true;
			startLeftsRef.current =
				from === "expanded" || mode === "expanded"
					? new Map()
					: locateFollowers(slideRef.current);
			if (mode !== "closed") setHasOpened(true);
			setMove({ from, to: mode, fromWidth, fromOffset });
			setArmed(false);
			frame = requestAnimationFrame(() => {
				frame = requestAnimationFrame(() => {
					setArmed(true);
					const settle = () => {
						if (settleRef.current !== settle) return;
						settleRef.current = null;
						clearTimeout(timer);
						movingRef.current = false;
						setSettled(mode);
						setMove(null);
					};
					settleRef.current = settle;
					timer = setTimeout(settle, durationMs + SETTLE_SLACK_MS);
				});
			});
		};
		holdingRef.current = true;
		const hold = onMoveStartRef.current?.({
			panel: layerRef.current,
			path: movePath(
				slideRef.current,
				widthRef.current,
				edge,
				from === "expanded" || mode === "expanded",
			),
		});
		if (hold) {
			void Promise.race([
				hold.catch(() => {}),
				new Promise((resolve) => setTimeout(resolve, MAX_HOLD_MS)),
			]).then(start);
		} else {
			start();
		}
		return () => {
			cancelled = true;
			settleRef.current = null;
			cancelAnimationFrame(frame);
			clearTimeout(timer);
		};
	}, [mode, durationMs, edge]);

	useEffect(() => {
		if (move === null && !movingRef.current) endHold(holdingRef, onMoveEndRef);
	}, [move]);

	useEffect(() => () => endHold(holdingRef, onMoveEndRef), []);

	useLayoutEffect(() => {
		const slide = slideRef.current;
		const to = move?.to;
		const next =
			slide && (to === "open" || to === "closed")
				? planFollowers(slide, startLeftsRef.current, widthRef.current, to)
				: [];
		releaseFollowers(
			followersRef.current.filter(
				({ element }) => !next.some((follower) => follower.element === element),
			),
		);
		followersRef.current = next;
		holdFollowers(next);
	}, [move]);

	useLayoutEffect(() => {
		if (armed) moveFollowers(followersRef.current, durationMs);
	}, [armed, durationMs]);

	useLayoutEffect(() => () => releaseFollowers(followersRef.current), []);

	const onTransitionEnd = (event: React.TransitionEvent) => {
		if (event.target === event.currentTarget) settleRef.current?.();
	};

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
			onTransitionEnd={onTransitionEnd}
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
				onTransitionEnd={onTransitionEnd}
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

function endHold(
	holdingRef: MutableRefObject<boolean>,
	onMoveEndRef: MutableRefObject<(() => void) | undefined>,
): void {
	if (!holdingRef.current) return;
	holdingRef.current = false;
	onMoveEndRef.current?.();
}

function movePath(
	slide: HTMLElement | null,
	width: number,
	edge: "left" | "right",
	expands: boolean,
): SidebarSlideMove["path"] {
	const box = (expands ? slide?.parentElement : slide)?.getBoundingClientRect();
	if (!box) return { top: 0, left: 0, width: 0, height: 0 };
	if (expands)
		return {
			top: box.top,
			left: box.left,
			width: box.width,
			height: box.height,
		};
	return {
		top: box.top,
		left: edge === "left" ? box.left : box.right - width,
		width,
		height: box.height,
	};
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
