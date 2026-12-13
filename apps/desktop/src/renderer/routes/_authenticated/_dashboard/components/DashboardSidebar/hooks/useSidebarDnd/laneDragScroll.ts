export const LANE_FOLD_SETTLE_MS = 400;

export function scrollParentOf(element: HTMLElement): HTMLElement | null {
	for (let node = element.parentElement; node; node = node.parentElement) {
		const { overflowY } = getComputedStyle(node);
		if (overflowY === "auto" || overflowY === "scroll") return node;
	}
	return null;
}

interface LaneDragScroll {
	isStarted: () => boolean;
	start: (scroller: Pick<HTMLElement, "scrollTop"> | null) => void;
	/** How far the list moved down in the view by scrolling, after the fold at pickup settled. */
	scrolledSinceFold: () => number;
	stop: () => void;
}

/**
 * The fold at pickup can clamp the scroll position, and that is not travel.
 * Scrolling after the fold is: it moves the folded lanes under a ghost that
 * holds still.
 */
export function createLaneDragScroll(
	settleMs = LANE_FOLD_SETTLE_MS,
): LaneDragScroll {
	let scroller: Pick<HTMLElement, "scrollTop"> | null = null;
	let settledScrollTop: number | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let started = false;
	const stop = () => {
		if (timer) clearTimeout(timer);
		timer = null;
		scroller = null;
		settledScrollTop = null;
		started = false;
	};
	return {
		isStarted: () => started,
		start: (next) => {
			stop();
			started = true;
			scroller = next;
			timer = setTimeout(() => {
				settledScrollTop = scroller?.scrollTop ?? null;
			}, settleMs);
		},
		scrolledSinceFold: () =>
			scroller && settledScrollTop !== null
				? settledScrollTop - scroller.scrollTop
				: 0,
		stop,
	};
}
