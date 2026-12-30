import { afterEach, expect, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { useWorkspaceResults } from "./useWorkspaceResults";

afterEach(cleanup);

test("bulk delete never gets the previous archive results under new filters", () => {
	const counts: number[] = [];
	const { rerender } = renderHook(
		(rows: string[]) => {
			const shown = useWorkspaceResults(rows, true, true, [], []);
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

test("the filters change in the same render as the rows they produced", () => {
	const narrow = {
		rows: ["a"],
		statusFilters: ["working" as const],
		projectFilters: ["desktop"],
	};
	const all = { rows: ["a", "b"], statusFilters: [], projectFilters: [] };
	const mismatched: boolean[] = [];
	const { rerender } = renderHook(
		(input: typeof narrow | typeof all) => {
			const shown = useWorkspaceResults(
				input.rows,
				true,
				false,
				input.statusFilters,
				input.projectFilters,
			);
			useLayoutEffect(() => {
				const hasAllRows = shown.workspaces === all.rows;
				mismatched.push(
					hasAllRows !== (shown.statusFilters === all.statusFilters) ||
						hasAllRows !== (shown.projectFilters === all.projectFilters),
				);
			});
		},
		{ initialProps: narrow },
	);
	rerender(all);
	expect(mismatched).not.toContain(true);
});
