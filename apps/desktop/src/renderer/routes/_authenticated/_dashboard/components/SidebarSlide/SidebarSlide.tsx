import { TabVisibilityContext } from "@superset/panes";
import {
	type CSSProperties,
	type MutableRefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import "./SidebarSlide.css";

export type SidebarSlideMode = "closed" | "open" | "expanded";

export interface SidebarSlideMove {
	/** The layer that moves. */
	panel: HTMLElement | null;
	/** The screen area the panel moves through. */
	path: { top: number; left: number; width: number; height: number };
}

/** What the page around the slide does while it moves. */
export interface SidebarSlideHold {
	/** Runs before each move. The move waits for it, up to MAX_HOLD_MS. */
	start: (move: SidebarSlideMove) => Promise<void> | undefined;
	/** Runs after each layout change of a move, before it paints. */
	layout: () => void;
	/** Runs once the panel is at rest after the moves that `start` saw. */
	end: () => void;
}

const MAX_HOLD_MS = 300;
const SETTLE_SLACK_MS = 100;

interface SidebarSlideProps {
	mode: SidebarSlideMode;
	width: number;
	hold?: SidebarSlideHold;
	keepMounted?: boolean;
	alwaysMounted?: boolean;
	durationMs?: number;
	edge?: "left" | "right";
	children: (fill: boolean) => React.ReactNode;
}

/** CSS moves the panel (SidebarSlide.css). This only sets the mode it shows. */
export function SidebarSlide({
	mode,
	width,
	hold,
	keepMounted = false,
	alwaysMounted = false,
	durationMs = 300,
	edge = "right",
	children,
}: SidebarSlideProps) {
	const [shown, setShown] = useState(mode);
	const [rested, setRested] = useState(mode);
	const [moving, setMoving] = useState(false);
	const [hasOpened, setHasOpened] = useState(mode !== "closed");
	const boxRef = useRef<HTMLDivElement>(null);
	const layerRef = useRef<HTMLDivElement>(null);
	const shownRef = useRef(shown);
	shownRef.current = shown;
	const widthRef = useRef(width);
	widthRef.current = width;
	const holdRef = useRef(hold);
	holdRef.current = hold;
	const holdingRef = useRef(false);

	useEffect(() => {
		const from = shownRef.current;
		if (from === mode) return;
		let cancelled = false;
		const show = () => {
			if (cancelled) return;
			if (mode !== "closed") setHasOpened(true);
			setShown(mode);
			setMoving(true);
		};
		holdingRef.current = true;
		const wait = holdRef.current?.start({
			panel: layerRef.current,
			path: movePath(
				boxRef.current,
				widthRef.current,
				edge,
				from === "expanded" || mode === "expanded",
			),
		});
		if (wait) {
			void Promise.race([
				wait.catch(() => {}),
				new Promise((resolve) => setTimeout(resolve, MAX_HOLD_MS)),
			]).then(show);
		} else {
			show();
		}
		return () => {
			cancelled = true;
		};
	}, [mode, edge]);

	const rest = useCallback(() => {
		setMoving(false);
		setRested(shownRef.current);
	}, []);

	useEffect(() => {
		if (!moving) {
			if (mode === shown) endHold(holdingRef, holdRef);
			return;
		}
		const timer = setTimeout(rest, durationMs + SETTLE_SLACK_MS);
		return () => clearTimeout(timer);
	}, [moving, mode, shown, durationMs, rest]);

	useEffect(() => () => endHold(holdingRef, holdRef), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new mode or a rest changes the layout
	useLayoutEffect(() => {
		if (holdingRef.current) holdRef.current?.layout();
	}, [shown, moving]);

	const onTransitionEnd = (event: React.TransitionEvent) => {
		if (moving && event.target === event.currentTarget) rest();
	};

	const fill = shown === "expanded";
	const hidden = !moving && shown === "closed";
	const mounted =
		alwaysMounted ||
		(hasOpened && (keepMounted || moving || shown !== "closed"));
	const content = useMemo(
		() => (mounted ? children(fill) : null),
		[children, fill, mounted],
	);
	const resizes = shown === "expanded" || rested === "expanded";

	return (
		<div
			ref={boxRef}
			data-sidebar-slide=""
			data-edge={edge}
			data-mode={shown}
			data-moving={moving ? (resizes ? "resize" : "slide") : undefined}
			onTransitionEnd={onTransitionEnd}
			style={
				{
					"--slide-width": `${width}px`,
					"--slide-time": `${durationMs}ms`,
				} as CSSProperties
			}
		>
			<div
				ref={layerRef}
				className="sidebar-slide-layer"
				data-browser-layer={moving || shown !== "open" ? "raised" : undefined}
				inert={hidden}
				onTransitionEnd={onTransitionEnd}
			>
				<TabVisibilityContext.Provider value={!hidden}>
					{content}
				</TabVisibilityContext.Provider>
			</div>
		</div>
	);
}

function endHold(
	holdingRef: MutableRefObject<boolean>,
	holdRef: MutableRefObject<SidebarSlideHold | undefined>,
): void {
	if (!holdingRef.current) return;
	holdingRef.current = false;
	holdRef.current?.end();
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
