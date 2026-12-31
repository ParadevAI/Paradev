import { afterAll, afterEach, expect, test } from "bun:test";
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
		view.result.current.onStartReached();
		view.result.current.onStartReached();
	});
	expect(pages).toHaveLength(1);
	expect(view.result.current).toMatchObject({ loading: true, failed: false });
	await settle(true);
	expect(view.result.current).toMatchObject({ loading: false, failed: false });
});

test("a page that did not load waits for a retry", async () => {
	const { pages, settle, view } = setup();
	act(() => view.result.current.onStartReached());
	await settle(false);
	expect(view.result.current).toMatchObject({ loading: false, failed: true });
	act(() => view.result.current.onStartReached());
	expect(pages).toHaveLength(1);
	act(() => view.result.current.retry());
	expect(pages).toHaveLength(2);
	expect(view.result.current).toMatchObject({ loading: true, failed: false });
	await settle(true);
});

test("a failure is dropped once nothing older is left, and stays dropped for the next session", async () => {
	const { pages, settle, view } = setup();
	act(() => view.result.current.onStartReached());
	await settle(false);
	view.rerender({ hasOlder: false });
	expect(view.result.current.failed).toBe(false);
	view.rerender({ hasOlder: true });
	expect(view.result.current.failed).toBe(false);
	act(() => view.result.current.onStartReached());
	expect(pages).toHaveLength(2);
	await settle(true);
});
