import { expect, test } from "bun:test";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { orderWorkspaces } from "./orderWorkspaces";

const row = (id: string) => ({ id }) as HostWorkspaceItem;

test("pinned rows come first in pin order, then the rest newest first", () => {
	const times: Record<string, number> = { a: 1, b: 3, c: 2, d: Number.NaN };
	const ordered = orderWorkspaces(
		["a", "b", "c", "d", "e"].map(row),
		{ e: 2, a: 1 },
		(item) => times[item.id] ?? 0,
	);
	expect(ordered.map((item) => item.id)).toEqual(["a", "e", "b", "c", "d"]);
});
