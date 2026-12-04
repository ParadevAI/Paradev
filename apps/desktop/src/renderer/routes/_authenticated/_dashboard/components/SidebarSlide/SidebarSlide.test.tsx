import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import type { SidebarSlideMode } from "./SidebarSlide";
import { SLIDE_FOLLOWER_CLASSNAME } from "./utils/followers";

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

const realFrames = {
	request: globalThis.requestAnimationFrame,
	cancel: globalThis.cancelAnimationFrame,
};
let frames = new Map<number, FrameRequestCallback>();
let nextFrameId = 1;

beforeEach(() => {
	jest.useFakeTimers();
	frames = new Map();
	globalThis.requestAnimationFrame = (callback) => {
		frames.set(nextFrameId, callback);
		return nextFrameId++;
	};
	globalThis.cancelAnimationFrame = (id) => void frames.delete(id);
});

afterEach(() => {
	cleanup();
	jest.useRealTimers();
	globalThis.requestAnimationFrame = realFrames.request;
	globalThis.cancelAnimationFrame = realFrames.cancel;
});

function runFrame() {
	const due = [...frames];
	frames.clear();
	for (const [, callback] of due) callback(0);
}

const settle = () =>
	act(() => {
		runFrame();
		runFrame();
		jest.advanceTimersByTime(1000);
	});

function renderSlide(mode: SidebarSlideMode, keepMounted = false) {
	const fills: boolean[] = [];
	const ui = (next: SidebarSlideMode) => (
		<SidebarSlide
			mode={next}
			width={300}
			keepMounted={keepMounted}
			durationMs={1}
		>
			{(fill) => {
				fills.push(fill);
				return <Panel />;
			}}
		</SidebarSlide>
	);
	const result = render(ui(mode));
	return {
		...result,
		fills,
		setMode: (next: SidebarSlideMode) => result.rerender(ui(next)),
		panel: () => result.queryByTestId("panel"),
	};
}

describe("SidebarSlide", () => {
	test("expanding and restoring keep the same panel node, filling while expanded", async () => {
		const slide = renderSlide("open");
		const node = slide.panel();
		slide.setMode("expanded");
		await settle();
		expect(slide.panel()).toBe(node);
		expect(slide.fills.at(-1)).toBe(true);
		slide.setMode("open");
		await settle();
		expect(slide.panel()).toBe(node);
		expect(slide.fills.at(-1)).toBe(false);
	});

	test("expanded takes the parent's full width in flow, from closed and from open", async () => {
		for (const from of ["closed", "open"] as const) {
			const slide = renderSlide(from, true);
			slide.setMode("expanded");
			const space = slide.panel()?.parentElement?.parentElement
				?.parentElement as HTMLElement;
			expect(space.style.transitionProperty).toBe("width");
			await settle();
			expect(space.style.width).toBe("100%");
			expect(space.className).toContain("shrink-0");
			expect(space.firstElementChild?.className).toContain("inset-0");
			slide.setMode(from);
			await settle();
			expect(space.style.width).toBe(from === "closed" ? "0px" : "");
			slide.unmount();
		}
	});

	test("mounts the panel only once opened and unmounts it on close unless kept", async () => {
		expect(renderSlide("closed").panel()).toBeNull();
		const slide = renderSlide("open");
		slide.setMode("closed");
		await settle();
		expect(slide.panel()).toBeNull();
	});

	test("a kept panel survives close and reopen, hidden and inert while closed", async () => {
		const slide = renderSlide("open", true);
		const node = slide.panel();
		slide.setMode("closed");
		await settle();
		const content = node?.parentElement;
		expect(slide.panel()).toBe(node);
		expect(content?.hasAttribute("inert")).toBe(true);
		expect(content?.className).toContain("invisible");
		expect(node?.dataset.visible).toBe("false");
		slide.setMode("open");
		await settle();
		expect(slide.panel()).toBe(node);
		expect(content?.hasAttribute("inert")).toBe(false);
		expect(node?.dataset.visible).toBe("true");
	});

	test("an always-mounted panel renders before its first open, hidden and inert, and shows once opened", async () => {
		const ui = (mode: SidebarSlideMode) => (
			<SidebarSlide mode={mode} width={300} alwaysMounted durationMs={1}>
				{() => <Panel />}
			</SidebarSlide>
		);
		const { getByTestId, rerender } = render(ui("closed"));
		const node = getByTestId("panel");
		expect(node.parentElement?.hasAttribute("inert")).toBe(true);
		expect(node.dataset.visible).toBe("false");
		rerender(ui("open"));
		await settle();
		expect(getByTestId("panel")).toBe(node);
		expect(node.parentElement?.hasAttribute("inert")).toBe(false);
		expect(node.dataset.visible).toBe("true");
	});

	test("opening and closing slide the panel over the main area without resizing it", () => {
		const ui = (mode: SidebarSlideMode) => (
			<SidebarSlide mode={mode} width={300} durationMs={1000}>
				{() => <Panel />}
			</SidebarSlide>
		);
		const { container, rerender } = render(ui("closed"));
		rerender(ui("open"));
		const space = container.querySelector<HTMLElement>("[data-sidebar-slide]");
		const layer = space?.firstElementChild as HTMLElement;
		expect(space?.style.width).toBe("0px");
		expect(layer.style.transform).toBe("translateX(300px)");
		expect(layer.style.transitionProperty).toBe("transform");
	});

	test("closing gives the main area its full width at once, under the panel", () => {
		const slide = renderSlide("open", true);
		slide.setMode("closed");
		const space = slide.panel()?.parentElement?.parentElement
			?.parentElement as HTMLElement;
		expect(space.style.width).toBe("0px");
		expect(slide.panel()?.parentElement?.parentElement?.style.width).toBe(
			"300px",
		);
	});

	test("a slide that reverses another one starts from the offset on screen", () => {
		const ui = (mode: SidebarSlideMode) => (
			<SidebarSlide mode={mode} width={300} durationMs={1000}>
				{() => <Panel />}
			</SidebarSlide>
		);
		const { container, rerender } = render(ui("open"));
		rerender(ui("closed"));
		const space = container.querySelector<HTMLElement>("[data-sidebar-slide]");
		if (!space) throw new Error("slide not rendered");
		const layer = space.firstElementChild as HTMLElement;
		space.getBoundingClientRect = () =>
			({ left: 1000, right: 1000 }) as DOMRect;
		layer.getBoundingClientRect = () => ({ left: 820, right: 1120 }) as DOMRect;
		rerender(ui("open"));
		expect(layer.style.transform).toBe("translateX(120px)");
	});

	test("a left-edge slide keeps its content pinned to the left while it moves", () => {
		const ui = (mode: SidebarSlideMode) => (
			<SidebarSlide mode={mode} width={300} edge="left" durationMs={1000}>
				{() => <Panel />}
			</SidebarSlide>
		);
		const { rerender, getByTestId } = render(ui("open"));
		rerender(ui("closed"));
		expect(getByTestId("panel").parentElement?.className).toContain("left-0");
	});

	test("a move waits for its hold, and releases it once, with the panel back in flow", async () => {
		let letGo = () => {};
		let moves = 0;
		const releasedAtWidth: string[] = [];
		const ui = (mode: SidebarSlideMode) => (
			<SidebarSlide
				mode={mode}
				width={300}
				alwaysMounted
				durationMs={1}
				onMoveStart={() => {
					moves++;
					return new Promise<void>((resolve) => {
						letGo = resolve;
					});
				}}
				onMoveEnd={() => releasedAtWidth.push(space.style.width)}
			>
				{() => <Panel />}
			</SidebarSlide>
		);
		const { container, rerender } = render(ui("closed"));
		const space = container.querySelector(
			"[data-sidebar-slide]",
		) as HTMLElement;
		const layer = space.firstElementChild as HTMLElement;
		rerender(ui("open"));
		expect(moves).toBe(1);
		expect(layer.style.transform).toBe("");
		await act(async () => letGo());
		expect(layer.style.transform).toBe("translateX(300px)");
		expect(releasedAtWidth).toEqual([]);
		await settle();
		expect(releasedAtWidth).toEqual([""]);
	});

	test("a move settles when its transition ends, before the fallback timer", async () => {
		const slide = renderSlide("open", true);
		slide.setMode("closed");
		const content = slide.panel()?.parentElement as HTMLElement;
		const layer = content.parentElement as HTMLElement;
		await act(() => {
			runFrame();
			runFrame();
		});
		await act(() => {
			content.dispatchEvent(new Event("transitionend", { bubbles: true }));
		});
		expect(content.hasAttribute("inert")).toBe(false);
		await act(() => {
			layer.dispatchEvent(new Event("transitionend", { bubbles: true }));
		});
		expect(content.hasAttribute("inert")).toBe(true);
	});

	test("a centered column beside the panel glides from where it was with the panel, and rests with it", async () => {
		const ui = (mode: SidebarSlideMode) => (
			<div>
				<div data-testid="column" className={SLIDE_FOLLOWER_CLASSNAME} />
				<SidebarSlide mode={mode} width={300} keepMounted durationMs={1}>
					{() => <Panel />}
				</SidebarSlide>
			</div>
		);
		const { container, getByTestId, rerender } = render(ui("open"));
		const column = getByTestId("column");
		const space = container.querySelector(
			"[data-sidebar-slide]",
		) as HTMLElement;
		column.getBoundingClientRect = () =>
			({ left: space.style.width === "0px" ? 500 : 350 }) as DOMRect;
		rerender(ui("closed"));
		expect(column.style.translate).toBe("-150px");
		await act(() => {
			runFrame();
			runFrame();
		});
		expect(column.style.translate).toBe("0px");
		expect(column.style.transition).toBe("translate 1ms ease");
		await settle();
		expect(column.style.translate).toBe("");
	});

	test("settles on the last mode when toggled mid-move", async () => {
		const slide = renderSlide("open", true);
		slide.setMode("closed");
		slide.setMode("open");
		slide.setMode("closed");
		await settle();
		expect(slide.panel()?.parentElement?.hasAttribute("inert")).toBe(true);
	});
});
