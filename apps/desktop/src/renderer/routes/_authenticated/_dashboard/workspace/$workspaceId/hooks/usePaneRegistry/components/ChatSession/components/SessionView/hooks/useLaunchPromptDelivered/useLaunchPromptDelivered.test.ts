import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import { useLaunchPromptDelivered } from "./useLaunchPromptDelivered";

afterEach(cleanup);

test("reports delivery once the transcript has a turn, so the launch status never leaves a gap before the turn's row", () => {
	const onDelivered = mock(() => {});
	const { rerender } = renderHook(
		(turns: ReadonlyMap<string, unknown>) =>
			useLaunchPromptDelivered(turns, onDelivered),
		{ initialProps: new Map<string, unknown>() },
	);
	expect(onDelivered).not.toHaveBeenCalled();
	rerender(new Map([["t1", { id: "t1", status: "running" }]]));
	expect(onDelivered).toHaveBeenCalledTimes(1);
});
