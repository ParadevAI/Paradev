import { afterAll, afterEach, expect, test } from "bun:test";
import type { LayoutChangeEvent } from "react-native";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useLoadOlderOnStart } = await import("./useLoadOlderOnStart");

afterEach(cleanup);

function setup() {
	const pages: ((loaded: boolean) => void)[] = [];
	const onLoadOlder = () =>
		new Promise<boolean>((resolve) => {
			pages.push(resolve);
		});
	const view = renderHook(
		({ hasOlder }) => useLoadOlderOnStart({ hasOlder, onLoadOlder }),
		{ initialProps: { hasOlder: true } },
	);
	const settle = (loaded: boolean) => act(async () => pages.at(-1)?.(loaded));
	return { pages, settle, view };
}

test("reaching the top loads one page and shows it loading", async () => {
	const { pages, settle, view } = setup();
	act(() => {
		view.result.current.listProps.onStartReached();
		view.result.current.listProps.onStartReached();
	});
	expect(pages).toHaveLength(1);
	expect(view.result.current).toMatchObject({ loading: true, failed: false });
	await settle(true);
	expect(view.result.current).toMatchObject({ loading: false, failed: false });
});

test("a page that did not load waits for a retry", async () => {
	const { pages, settle, view } = setup();
	act(() => view.result.current.listProps.onStartReached());
	await settle(false);
	expect(view.result.current).toMatchObject({ loading: false, failed: true });
	act(() => view.result.current.listProps.onStartReached());
	expect(pages).toHaveLength(1);
	act(() => view.result.current.retry());
	expect(pages).toHaveLength(2);
	expect(view.result.current).toMatchObject({ loading: true, failed: false });
	await settle(true);
});

test("a failure is dropped once nothing older is left, and stays dropped for the next session", async () => {
	const { pages, settle, view } = setup();
	act(() => view.result.current.listProps.onStartReached());
	await settle(false);
	view.rerender({ hasOlder: false });
	expect(view.result.current.failed).toBe(false);
	view.rerender({ hasOlder: true });
	expect(view.result.current.failed).toBe(false);
	act(() => view.result.current.listProps.onStartReached());
	expect(pages).toHaveLength(2);
	await settle(true);
});

const layout = (height: number) =>
	({ nativeEvent: { layout: { height } } }) as LayoutChangeEvent;

test("a chat that does not fill the screen loads on by itself, until it does or a page fails", async () => {
	const { pages, settle, view } = setup();
	const drawn = (height: number) =>
		act(() => view.result.current.listProps.onContentSizeChange(402, height));
	act(() => view.result.current.listProps.onLayout(layout(800)));
	expect(pages).toHaveLength(0);
	drawn(120);
	expect(pages).toHaveLength(1);
	await settle(true);
	drawn(1100);
	expect(pages).toHaveLength(2);
	await settle(true);
	drawn(1200);
	expect(pages).toHaveLength(2);
	drawn(900);
	await settle(false);
	drawn(950);
	expect(pages).toHaveLength(3);
});

test("a new source does not wait for the page of the one before, or take its failure", async () => {
	const asked: string[] = [];
	const answers = new Map<string, (loaded: boolean) => void>();
	const from = (source: string) => () => {
		asked.push(source);
		return new Promise<boolean>((resolve) => answers.set(source, resolve));
	};
	const stored = from("stored");
	const live = from("live");
	const view = renderHook(
		({ onLoadOlder }) => useLoadOlderOnStart({ hasOlder: true, onLoadOlder }),
		{ initialProps: { onLoadOlder: stored } },
	);
	act(() => view.result.current.listProps.onStartReached());
	view.rerender({ onLoadOlder: live });
	expect(view.result.current.loading).toBe(false);
	act(() => view.result.current.listProps.onStartReached());
	expect(asked).toEqual(["stored", "live"]);
	await act(async () => answers.get("stored")?.(false));
	expect(view.result.current).toMatchObject({ loading: true, failed: false });
	await act(async () => answers.get("live")?.(true));
	expect(view.result.current).toMatchObject({ loading: false, failed: false });
});
