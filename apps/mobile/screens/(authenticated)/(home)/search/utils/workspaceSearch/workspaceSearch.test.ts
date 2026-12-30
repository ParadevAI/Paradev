import { expect, test } from "bun:test";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { orderWorkspaces } from "@/screens/(authenticated)/hooks/useScopedWorkspaces/utils/orderWorkspaces";
import { filterWorkspaces } from "./workspaceSearch";

const row = (
	id: string,
	name: string,
	branch: string,
	projectId: string | null = null,
) => ({ id, name, branch, projectId }) as HostWorkspaceItem;

test("search keeps pins and activity order while narrowing and clearing the query", () => {
	const rows = [
		row("a", "One", "main", "project"),
		row("b", "Two", "fix/signup"),
		row("c", "Fix login", "main"),
		row("d", "Four", "main"),
	];
	const sorted = orderWorkspaces(rows, { a: 2, b: 1 }, (item) =>
		rows.indexOf(item),
	);
	const search = (query: string) =>
		filterWorkspaces(
			sorted,
			query,
			new Map([["project", "Fixes"]]),
			new Map([["d", [{ title: "Fix tests" }]]]),
		);
	expect(search(" FIX ").map((item) => item.id)).toEqual(["b", "a", "d", "c"]);
	expect(search("fix l").map((item) => item.id)).toEqual(["c"]);
	expect(search(" ")).toBe(sorted);
	expect(rows[0]?.id).toBe("a");
});

test("a missing date on an unrelated row cannot change the first match", () => {
	const older = row("a", "Fix login", "main");
	const newer = row("c", "Fix crash", "main");
	const sorted = orderWorkspaces(
		[older, row("b", "Other", "main"), newer],
		{},
		(item) => (item === older ? 1 : item === newer ? 2 : Number.NaN),
	);
	expect(filterWorkspaces(sorted, "fix", new Map(), new Map())).toEqual([
		newer,
		older,
	]);
});
