import { type RefObject, useEffect, useRef } from "react";

interface ScrollPosition {
	scrollTop: number;
	scrollLeft: number;
}

interface UseScrollRestoreOptions {
	scroller: HTMLElement | null;
	contentRef: RefObject<HTMLElement | null>;
	initialScrollPosition?: ScrollPosition;
	onScrollPositionChange?: (position: ScrollPosition) => void;
}

const USER_INPUT_EVENTS = ["wheel", "pointerdown", "keydown"] as const;

export function useScrollRestore({
	scroller,
	contentRef,
	initialScrollPosition,
	onScrollPositionChange,
}: UseScrollRestoreOptions): void {
	const positionRef = useRef(initialScrollPosition);
	const onScrollPositionChangeRef = useRef(onScrollPositionChange);
	onScrollPositionChangeRef.current = onScrollPositionChange;

	useEffect(() => {
		const content = contentRef.current;
		if (!scroller || !content) return;

		let pending = positionRef.current;
		let restoredTop: number | undefined;

		// The content renders after mount, and the browser clamps an offset
		// past the end, so apply the offset again each time the layout changes.
		const observer = new ResizeObserver(() => {
			if (!pending) return;
			scroller.scrollTop = pending.scrollTop;
			scroller.scrollLeft = pending.scrollLeft;
			restoredTop = scroller.scrollTop;
			if (restoredTop >= pending.scrollTop - 1) stopRestoring();
		});
		const stopRestoring = () => {
			pending = undefined;
			observer.disconnect();
		};
		const handleScroll = () => {
			if (pending) {
				if (scroller.scrollTop === restoredTop) return;
				stopRestoring();
			}
			positionRef.current = {
				scrollTop: scroller.scrollTop,
				scrollLeft: scroller.scrollLeft,
			};
			onScrollPositionChangeRef.current?.(positionRef.current);
		};

		if (pending) {
			observer.observe(content);
			observer.observe(scroller);
		}
		scroller.addEventListener("scroll", handleScroll, { passive: true });
		for (const type of USER_INPUT_EVENTS) {
			scroller.addEventListener(type, stopRestoring, { passive: true });
		}

		return () => {
			observer.disconnect();
			scroller.removeEventListener("scroll", handleScroll);
			for (const type of USER_INPUT_EVENTS) {
				scroller.removeEventListener(type, stopRestoring);
			}
		};
	}, [scroller, contentRef]);
}
