import { afterEach, expect, mock, test } from "bun:test";
import type { SidePaneData } from "../../types";

const { cleanup, renderHook } = await import("@testing-library/react");
const { useCloseGonePanes } = await import("./useCloseGonePanes");

afterEach(cleanup);

const idOf = (data: SidePaneData) =>
	data.kind === "task" ? data.taskId : null;

test("what was here and is gone closes its tab; what was never here keeps it", () => {
	const closePanes = mock((_: (data: SidePaneData) => boolean) => {});
	const { rerender } = renderHook(
		({ items }: { items: { id: string }[] | undefined }) =>
			useCloseGonePanes({ items, idOf, closePanes }),
		{ initialProps: { items: undefined as { id: string }[] | undefined } },
	);
	rerender({ items: [{ id: "a" }, { id: "b" }] });
	expect(closePanes).not.toHaveBeenCalled();
	rerender({ items: [{ id: "b" }] });
	expect(closePanes).toHaveBeenCalledTimes(1);
	const isClosed = closePanes.mock.calls[0]?.[0];
	expect(isClosed?.({ kind: "task", taskId: "a" })).toBe(true);
	expect(isClosed?.({ kind: "task", taskId: "never-here" })).toBe(false);
	expect(isClosed?.({ kind: "tasks" })).toBe(false);
});
