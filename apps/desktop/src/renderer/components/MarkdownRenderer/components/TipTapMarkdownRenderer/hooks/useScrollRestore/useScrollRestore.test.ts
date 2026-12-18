import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import { useScrollRestore } from "./useScrollRestore";

const SAVED = { scrollTop: 600, scrollLeft: 0 };

const RealResizeObserver = globalThis.ResizeObserver;
let resized: (element: Element) => void = () => {};

beforeEach(() => {
	globalThis.ResizeObserver = class implements ResizeObserver {
		private readonly observed = new Set<Element>();
		constructor(callback: ResizeObserverCallback) {
			resized = (element) => {
				if (this.observed.has(element)) callback([], this);
			};
		}
		observe(element: Element) {
			this.observed.add(element);
		}
		unobserve(element: Element) {
			this.observed.delete(element);
		}
		disconnect() {
			this.observed.clear();
		}
	};
});

afterEach(() => {
	cleanup();
	globalThis.ResizeObserver = RealResizeObserver;
});

// happy-dom has no layout: clamp `scrollTop` to the content height as a browser does.
function createScroller(maxScrollTop: number) {
	const scroller = document.createElement("div");
	const layout = { maxScrollTop };
	let scrollTop = 0;
	Object.defineProperty(scroller, "scrollTop", {
		get: () => scrollTop,
		set: (value: number) => {
			scrollTop = Math.min(value, layout.maxScrollTop);
		},
	});
	return { scroller, layout };
}

function renderScroller({
	initialScrollPosition,
	maxScrollTop = 0,
}: {
	initialScrollPosition?: typeof SAVED;
	maxScrollTop?: number;
}) {
	const { scroller, layout } = createScroller(maxScrollTop);
	const content = document.createElement("article");
	const contentRef = { current: content };
	const onScrollPositionChange = mock(
		(_position: { scrollTop: number; scrollLeft: number }) => {},
	);
	const { rerender } = renderHook(
		(props: { scroller: HTMLElement }) =>
			useScrollRestore({
				scroller: props.scroller,
				contentRef,
				initialScrollPosition,
				onScrollPositionChange,
			}),
		{ initialProps: { scroller } },
	);
	return {
		scroller,
		content,
		contentRef,
		layout,
		onScrollPositionChange,
		rerender,
	};
}

describe("useScrollRestore", () => {
	test("applies the saved offset when the content is tall enough to hold it", () => {
		const { scroller, content, layout } = renderScroller({
			initialScrollPosition: SAVED,
		});

		resized(content);
		expect(scroller.scrollTop).toBe(0);

		layout.maxScrollTop = 2000;
		resized(content);
		expect(scroller.scrollTop).toBe(600);
	});

	test("applies the saved offset when a smaller scroller makes it reachable", () => {
		const { scroller, content, layout } = renderScroller({
			initialScrollPosition: SAVED,
			maxScrollTop: 200,
		});
		resized(content);
		expect(scroller.scrollTop).toBe(200);

		layout.maxScrollTop = 700;
		resized(scroller);

		expect(scroller.scrollTop).toBe(600);
	});

	test("does not report the clamped offset while the content loads", () => {
		const { scroller, content, onScrollPositionChange } = renderScroller({
			initialScrollPosition: SAVED,
		});

		resized(content);
		scroller.dispatchEvent(new Event("scroll"));

		expect(onScrollPositionChange).not.toHaveBeenCalled();
	});

	test("stops restoring after the offset is applied", () => {
		const { scroller, content } = renderScroller({
			initialScrollPosition: SAVED,
			maxScrollTop: 2000,
		});
		resized(content);

		scroller.scrollTop = 900;
		resized(content);

		expect(scroller.scrollTop).toBe(900);
	});

	test("user input before the content loads cancels the restore", () => {
		const { scroller, content, layout } = renderScroller({
			initialScrollPosition: SAVED,
		});
		resized(content);

		scroller.dispatchEvent(new Event("wheel"));
		layout.maxScrollTop = 2000;
		resized(content);

		expect(scroller.scrollTop).toBe(0);
	});

	test("a scroll from another source cancels the restore and is reported", () => {
		const { scroller, content, layout, onScrollPositionChange } =
			renderScroller({ initialScrollPosition: SAVED, maxScrollTop: 300 });
		resized(content);

		scroller.scrollTop = 120;
		scroller.dispatchEvent(new Event("scroll"));
		layout.maxScrollTop = 2000;
		resized(content);

		expect(scroller.scrollTop).toBe(120);
		expect(onScrollPositionChange.mock.calls).toEqual([
			[{ scrollTop: 120, scrollLeft: 0 }],
		]);
	});

	test("a replaced scroller starts at the last position and reports its scrolls", () => {
		const { scroller, contentRef, onScrollPositionChange, rerender } =
			renderScroller({ maxScrollTop: 2000 });
		scroller.scrollTop = 120;
		scroller.dispatchEvent(new Event("scroll"));

		const replacement = createScroller(2000).scroller;
		contentRef.current = document.createElement("article");
		rerender({ scroller: replacement });
		resized(contentRef.current);
		expect(replacement.scrollTop).toBe(120);

		replacement.scrollTop = 300;
		replacement.dispatchEvent(new Event("scroll"));
		expect(onScrollPositionChange.mock.lastCall).toEqual([
			{ scrollTop: 300, scrollLeft: 0 },
		]);
	});
});
