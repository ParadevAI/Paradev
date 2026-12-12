import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import { useScrollRestore } from "./useScrollRestore";

const SAVED = { scrollTop: 600, scrollLeft: 0 };

const RealResizeObserver = globalThis.ResizeObserver;
let contentResized: () => void = () => {};

beforeEach(() => {
	globalThis.ResizeObserver = class implements ResizeObserver {
		private observing = false;
		constructor(callback: ResizeObserverCallback) {
			contentResized = () => {
				if (this.observing) callback([], this);
			};
		}
		observe() {
			this.observing = true;
		}
		unobserve() {}
		disconnect() {
			this.observing = false;
		}
	};
});

afterEach(() => {
	cleanup();
	globalThis.ResizeObserver = RealResizeObserver;
});

// happy-dom has no layout: clamp `scrollTop` to the content height as a browser does.
function renderScroller(initialScrollPosition?: typeof SAVED) {
	const scroller = document.createElement("div");
	const content = document.createElement("article");
	const layout = { maxScrollTop: 0 };
	let scrollTop = 0;
	Object.defineProperty(scroller, "scrollTop", {
		get: () => scrollTop,
		set: (value: number) => {
			scrollTop = Math.min(value, layout.maxScrollTop);
		},
	});
	const onScrollPositionChange = mock(
		(_position: { scrollTop: number; scrollLeft: number }) => {},
	);
	renderHook(() =>
		useScrollRestore({
			scrollRef: { current: scroller },
			contentRef: { current: content },
			initialScrollPosition,
			onScrollPositionChange,
		}),
	);
	return { scroller, layout, onScrollPositionChange };
}

describe("useScrollRestore", () => {
	test("applies the saved offset when the content is tall enough to hold it", () => {
		const { scroller, layout } = renderScroller(SAVED);

		contentResized();
		expect(scroller.scrollTop).toBe(0);

		layout.maxScrollTop = 2000;
		contentResized();
		expect(scroller.scrollTop).toBe(600);
	});

	test("does not report the clamped offset while the content loads", () => {
		const { scroller, onScrollPositionChange } = renderScroller(SAVED);

		contentResized();
		scroller.dispatchEvent(new Event("scroll"));

		expect(onScrollPositionChange).not.toHaveBeenCalled();
	});

	test("stops restoring after the offset is applied", () => {
		const { scroller, layout } = renderScroller(SAVED);
		layout.maxScrollTop = 2000;
		contentResized();

		scroller.scrollTop = 900;
		contentResized();

		expect(scroller.scrollTop).toBe(900);
	});

	test("user input before the content loads cancels the restore", () => {
		const { scroller, layout } = renderScroller(SAVED);
		contentResized();

		scroller.dispatchEvent(new Event("wheel"));
		layout.maxScrollTop = 2000;
		contentResized();

		expect(scroller.scrollTop).toBe(0);
	});

	test("a scroll from another source cancels the restore and is reported", () => {
		const { scroller, layout, onScrollPositionChange } = renderScroller(SAVED);
		layout.maxScrollTop = 300;
		contentResized();

		scroller.scrollTop = 120;
		scroller.dispatchEvent(new Event("scroll"));
		layout.maxScrollTop = 2000;
		contentResized();

		expect(scroller.scrollTop).toBe(120);
		expect(onScrollPositionChange.mock.calls).toEqual([
			[{ scrollTop: 120, scrollLeft: 0 }],
		]);
	});
});
