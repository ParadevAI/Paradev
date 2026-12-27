import { expect, test } from "bun:test";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { filterWorkspaces, orderWorkspaces } from "./workspaceSearch";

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
