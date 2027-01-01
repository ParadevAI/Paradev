import { afterAll, expect, mock, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const { renderHook } = await import("@testing-library/react");
const { useOnReconnect } = await import("./useOnReconnect");

test("only an open after a drop counts as a reconnect", () => {
	const onReconnect = mock(() => {});
	const { rerender } = renderHook(
		(props: { open: boolean }) => useOnReconnect(props.open, onReconnect),
		{ initialProps: { open: false } },
	);
	rerender({ open: true });
	expect(onReconnect).not.toHaveBeenCalled();
	rerender({ open: false });
	rerender({ open: true });
	expect(onReconnect).toHaveBeenCalledTimes(1);
});
