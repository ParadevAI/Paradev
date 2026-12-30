import { afterEach, expect, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { useWorkspaceResults } from "./useWorkspaceResults";

afterEach(cleanup);

test("bulk delete never gets the previous archive results under new filters", () => {
	const counts: number[] = [];
	const { rerender } = renderHook(
		(rows: string[]) => {
			const shown = useWorkspaceResults(rows, true, true, []);
			useLayoutEffect(() => {
				counts.push(shown.workspaces.length);
			});
		},
		{ initialProps: ["a", "b"] },
	);
	counts.length = 0;
	rerender(["a"]);
	expect(counts).toEqual([1]);
});

test("switching tabs never shows live rows in Archived or archive controls on live rows", () => {
	const rows = ["live"];
	const archived = ["archived"];
	const stale: boolean[] = [];
	const { rerender } = renderHook(
		(isArchived: boolean) => {
			const shown = useWorkspaceResults(
				isArchived ? archived : rows,
				true,
				isArchived,
				[],
			);
			useLayoutEffect(() => {
				stale.push(
					shown.isArchivedView !== isArchived ||
						shown.workspaces !== (isArchived ? archived : rows),
				);
			});
		},
		{ initialProps: false },
	);
	rerender(true);
	rerender(false);
	expect(stale).not.toContain(true);
});

test("the status filter changes in the same render as the rows it produced", () => {
	const working = { rows: ["a"], statusFilters: ["working" as const] };
	const all = { rows: ["a", "b"], statusFilters: [] };
	const mismatched: boolean[] = [];
	const { rerender } = renderHook(
		(input: typeof working | typeof all) => {
			const shown = useWorkspaceResults(
				input.rows,
				true,
				false,
				input.statusFilters,
			);
			useLayoutEffect(() => {
				mismatched.push(
					(shown.workspaces === all.rows) !==
						(shown.statusFilters === all.statusFilters),
				);
			});
		},
		{ initialProps: working },
	);
	rerender(all);
	expect(mismatched).not.toContain(true);
});
