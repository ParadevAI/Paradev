import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type {
	SidebarSlideHold,
	SidebarSlideMode,
	SidebarSlideMove,
} from "./SidebarSlide";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, render } = await import("@testing-library/react");
const { SidebarSlide } = await import("./SidebarSlide");
const { useIsTabVisible } = await import("@superset/panes");

function Panel() {
	return (
		<div data-testid="panel" data-visible={String(useIsTabVisible())}>
			panel
		</div>
	);
}

beforeEach(() => {
	jest.useFakeTimers();
});

afterEach(() => {
	cleanup();
	jest.useRealTimers();
});

const atRest = () =>
	act(() => {
		jest.advanceTimersByTime(1000);
	});

function renderSlide(
	mode: SidebarSlideMode,
	options: {
		keepMounted?: boolean;
		alwaysMounted?: boolean;
		hold?: SidebarSlideHold;
	} = {},
) {
	const fills: boolean[] = [];
	const ui = (next: SidebarSlideMode) => (
		<SidebarSlide mode={next} width={300} durationMs={1} {...options}>
			{(fill) => {
				fills.push(fill);
				return <Panel />;
			}}
		</SidebarSlide>
	);
	const result = render(ui(mode));
	const box = result.container.querySelector(
		"[data-sidebar-slide]",
	) as HTMLElement;
	return {
		...result,
		fills,
		box,
		layer: box.firstElementChild as HTMLElement,
		setMode: (next: SidebarSlideMode) => result.rerender(ui(next)),
		panel: () => result.queryByTestId("panel"),
	};
}

describe("SidebarSlide", () => {
	test("shows a new mode at once, and marks a move between open and closed as a slide", async () => {
		const slide = renderSlide("open");
		expect(slide.box.dataset.mode).toBe("open");
		expect(slide.box.dataset.moving).toBeUndefined();
		slide.setMode("closed");
		expect(slide.box.dataset.mode).toBe("closed");
		expect(slide.box.dataset.moving).toBe("slide");
		expect(slide.box.style.getPropertyValue("--slide-width")).toBe("300px");
		await atRest();
		expect(slide.box.dataset.moving).toBeUndefined();
	});

	test("a move to or from expanded is a resize, not a slide", async () => {
		const slide = renderSlide("open");
		slide.setMode("expanded");
		expect(slide.box.dataset.moving).toBe("resize");
		await atRest();
		slide.setMode("open");
		expect(slide.box.dataset.moving).toBe("resize");
	});

	test("undoing an expand before it rests is a resize, not a slide", () => {
		const slide = renderSlide("open");
		slide.setMode("expanded");
		slide.setMode("open");
		expect(slide.box.dataset.mode).toBe("open");
		expect(slide.box.dataset.moving).toBe("resize");
	});

	test("expanding and restoring keep the same panel node, filling while expanded", async () => {
		const slide = renderSlide("open");
		const node = slide.panel();
		slide.setMode("expanded");
		await atRest();
		expect(slide.panel()).toBe(node);
		expect(slide.fills.at(-1)).toBe(true);
		slide.setMode("open");
		await atRest();
		expect(slide.panel()).toBe(node);
		expect(slide.fills.at(-1)).toBe(false);
	});

	test("mounts the panel only once opened and unmounts it on close unless kept", async () => {
		expect(renderSlide("closed").panel()).toBeNull();
		const slide = renderSlide("open");
		slide.setMode("closed");
		expect(slide.panel()).not.toBeNull();
		await atRest();
		expect(slide.panel()).toBeNull();
	});

	test("a kept panel survives close and reopen, inert and not visible once closed", async () => {
		const slide = renderSlide("open", { keepMounted: true });
		const node = slide.panel();
		slide.setMode("closed");
		expect(slide.layer.hasAttribute("inert")).toBe(false);
		await atRest();
		expect(slide.panel()).toBe(node);
		expect(slide.layer.hasAttribute("inert")).toBe(true);
		expect(node?.dataset.visible).toBe("false");
		slide.setMode("open");
		await atRest();
		expect(slide.panel()).toBe(node);
		expect(slide.layer.hasAttribute("inert")).toBe(false);
		expect(node?.dataset.visible).toBe("true");
	});

	test("an always-mounted panel renders before its first open, inert, and shows once opened", async () => {
		const slide = renderSlide("closed", { alwaysMounted: true });
		const node = slide.panel();
		expect(node).not.toBeNull();
		expect(slide.layer.hasAttribute("inert")).toBe(true);
		expect(node?.dataset.visible).toBe("false");
		slide.setMode("open");
		await atRest();
		expect(slide.panel()).toBe(node);
		expect(node?.dataset.visible).toBe("true");
	});

	test("a move comes to rest when the panel's transition ends, before the fallback timer", async () => {
		const slide = renderSlide("open", { keepMounted: true });
		slide.setMode("closed");
		await act(() => {
			slide
				.panel()
				?.dispatchEvent(new Event("transitionend", { bubbles: true }));
		});
		expect(slide.box.dataset.moving).toBe("slide");
		await act(() => {
			slide.layer.dispatchEvent(new Event("transitionend", { bubbles: true }));
		});
		expect(slide.box.dataset.moving).toBeUndefined();
		expect(slide.layer.hasAttribute("inert")).toBe(true);
	});

	test("rests on the last mode when toggled mid-move", async () => {
		const slide = renderSlide("open", { keepMounted: true });
		slide.setMode("closed");
		slide.setMode("open");
		slide.setMode("closed");
		await atRest();
		expect(slide.box.dataset.mode).toBe("closed");
		expect(slide.layer.hasAttribute("inert")).toBe(true);
	});

	test("a move waits for its hold, lays out once it shows, and releases once at rest", async () => {
		let letGo = () => {};
		const laidOut: (string | undefined)[] = [];
		const released: (string | undefined)[] = [];
		const slide = renderSlide("closed", {
			alwaysMounted: true,
			hold: {
				start: () =>
					new Promise<void>((resolve) => {
						letGo = resolve;
					}),
				layout: () => laidOut.push(slide.box.dataset.mode),
				end: () => released.push(slide.box.dataset.mode),
			},
		});
		slide.setMode("open");
		expect(slide.box.dataset.mode).toBe("closed");
		expect(laidOut).toEqual([]);
		await act(async () => letGo());
		expect(slide.box.dataset.mode).toBe("open");
		expect(laidOut).toEqual(["open"]);
		expect(released).toEqual([]);
		await atRest();
		expect(released).toEqual(["open"]);
	});

	test("a move called off while its hold is taken releases the hold without moving", async () => {
		const released: string[] = [];
		const slide = renderSlide("open", {
			hold: {
				start: () => new Promise<void>(() => {}),
				layout: () => {},
				end: () => released.push("end"),
			},
		});
		slide.setMode("closed");
		expect(released).toEqual([]);
		slide.setMode("open");
		expect(released).toEqual(["end"]);
		expect(slide.box.dataset.mode).toBe("open");
		await atRest();
		expect(slide.box.dataset.mode).toBe("open");
	});

	test("a move does not wait longer than the hold allows", async () => {
		const slide = renderSlide("open", {
			hold: {
				start: () => new Promise<void>(() => {}),
				layout: () => {},
				end: () => {},
			},
		});
		slide.setMode("closed");
		expect(slide.box.dataset.mode).toBe("open");
		await act(async () => {
			jest.advanceTimersByTime(300);
		});
		expect(slide.box.dataset.mode).toBe("closed");
	});

	test("a panel that has never opened still gives its first opening a path to hold", () => {
		const moves: SidebarSlideMove[] = [];
		const slide = renderSlide("closed", {
			hold: {
				start: (move) => void moves.push(move),
				layout: () => {},
				end: () => {},
			},
		});
		expect(slide.panel()).toBeNull();
		slide.box.getBoundingClientRect = () =>
			({ top: 40, right: 1200, height: 800 }) as DOMRect;
		slide.setMode("open");
		expect(moves[0]?.panel).toBe(slide.layer);
		expect(moves[0]?.path).toEqual({
			top: 40,
			left: 900,
			width: 300,
			height: 800,
		});
	});
});
