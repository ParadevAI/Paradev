import { beforeEach, expect, test } from "bun:test";
import type { BoxPressure } from "@superset/shared/box-pressure";
import { useBoxPressureStore } from "./box-pressure";

beforeEach(() =>
	useBoxPressureStore.setState({ workspaces: {}, dismissed: {} }),
);

test("clear forgets dismissals, so a new subscription shows a critical box again", () => {
	const { apply, dismiss, clear } = useBoxPressureStore.getState();
	const critical: BoxPressure = {
		level: "critical",
		limitedBy: ["memory"],
		at: 1,
	};
	apply({ type: "box-pressure", snapshot: true, workspaces: { a: critical } });
	dismiss("a");
	clear();
	apply({ type: "box-pressure", snapshot: true, workspaces: { a: critical } });
	expect(useBoxPressureStore.getState().dismissed).toEqual({});
});
