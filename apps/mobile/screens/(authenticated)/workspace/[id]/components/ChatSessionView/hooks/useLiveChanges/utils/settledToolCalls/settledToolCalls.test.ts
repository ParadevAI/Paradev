import { expect, test } from "bun:test";
import type { SessionSnapshot } from "@superset/chat/core";
import { settledToolCalls } from "./settledToolCalls";

test("counts only the finished tool calls of the given turn", () => {
	const stored = (id: string, turnId: string, status: string) =>
		[id, { turnId, item: { id, kind: "tool_call", status } }] as const;
	const items = new Map([
		stored("a", "t1", "completed"),
		stored("b", "t2", "completed"),
		stored("c", "t2", "failed"),
		stored("d", "t2", "running"),
	]) as unknown as SessionSnapshot["items"];
	expect(settledToolCalls(items, "t2")).toBe(2);
	expect(settledToolCalls(items, null)).toBe(0);
});
