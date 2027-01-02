import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { tasksList } from "./list";

describe("tasks_list", () => {
	test("expands date-only due bounds and passes sorting to Paradev tasks", async () => {
		let query: unknown;
		const ctx = {
			organizationId: "org-1",
			api: {
				task: {
					list: {
						query: async (input: unknown) => {
							query = input;
							return [];
						},
					},
				},
			},
		} as unknown as ToolContext;
		await tasksList.run(
			tasksList.input.parse({
				tracker: "superset",
				dueDateFrom: "2026-07-10",
				sortBy: "dueDate",
				sortOrder: "asc",
			}),
			ctx,
		);
		expect(query).toMatchObject({
			dueDateFrom: "2026-07-10T00:00:00Z",
			sortBy: "dueDate",
			sortOrder: "asc",
		});
	});

	function linearContext(
		issues: Array<Record<string, unknown>>,
		pageSize = issues.length,
	) {
		const queries: Record<string, unknown>[] = [];
		const ctx = {
			organizationId: "org-1",
			api: {
				integration: {
					linear: {
						issues: {
							query: async (input: Record<string, unknown>) => {
								queries.push(input);
								const start = Number(input.cursor ?? 0);
								const end = start + pageSize;
								return {
									issues: issues.slice(start, end),
									nextCursor: end < issues.length ? String(end) : null,
								};
							},
						},
					},
				},
			},
		} as unknown as ToolContext;
		return { ctx, queries };
	}

	const issue = (
		identifier: string,
		fields: { priority?: string; dueDate?: string | null; createdAt?: string },
	) => ({
		identifier,
		priority: "none",
		dueDate: null,
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		...fields,
	});

	async function listLinear(
		issues: Array<Record<string, unknown>>,
		input: Record<string, unknown>,
		pageSize?: number,
	) {
		const { ctx, queries } = linearContext(issues, pageSize);
		const result = (await tasksList.run(
			tasksList.input.parse({ tracker: "linear", ...input }),
			ctx,
		)) as Array<{ identifier: string }>;
		return { identifiers: result.map((row) => row.identifier), queries };
	}

	test("passes sorting to Linear and defaults the field and direction", async () => {
		const { queries } = await listLinear([], { sortOrder: "asc" });
		expect(queries[0]).toMatchObject({ sortBy: "createdAt", sortOrder: "asc" });
		const unsorted = await listLinear([], {});
		expect(unsorted.queries[0]?.sortBy).toBeUndefined();
	});

	test("sorts fetched Linear issues by priority like Paradev tasks", async () => {
		const issues = [
			issue("A", { priority: "low" }),
			issue("B", { priority: "none" }),
			issue("C", { priority: "urgent" }),
		];
		expect(
			(await listLinear(issues, { search: "x", sortBy: "priority" }))
				.identifiers,
		).toEqual(["C", "A", "B"]);
		expect(
			(
				await listLinear(issues, {
					search: "x",
					sortBy: "priority",
					sortOrder: "asc",
				})
			).identifiers,
		).toEqual(["B", "A", "C"]);
	});

	test("keeps searched Linear issues without a due date last in both directions", async () => {
		const issues = [
			issue("A", { dueDate: null }),
			issue("B", { dueDate: "2026-03-01" }),
			issue("C", { dueDate: "2026-02-01" }),
		];
		for (const [sortOrder, expected] of [
			["asc", ["C", "B", "A"]],
			["desc", ["B", "C", "A"]],
		] as const) {
			expect(
				(
					await listLinear(issues, {
						search: "x",
						sortBy: "dueDate",
						sortOrder,
					})
				).identifiers,
			).toEqual([...expected]);
		}
	});

	test("pages a sorted Linear search without dropping or repeating issues", async () => {
		const issues = [
			issue("A", { priority: "low" }),
			issue("B", { priority: "none" }),
			issue("C", { priority: "urgent" }),
		];
		const pages = [];
		for (const offset of [0, 1, 2]) {
			const page = await listLinear(
				issues,
				{ search: "x", sortBy: "priority", limit: 1, offset },
				1,
			);
			pages.push(...page.identifiers);
		}
		expect(pages).toEqual(["C", "A", "B"]);
	});

	test("stops fetching Linear issues once the page is filled", async () => {
		const issues = [issue("A", {}), issue("B", {}), issue("C", {})];
		for (const input of [
			{ sortBy: "priority" },
			{ search: "x" },
			{ search: " ", sortBy: "priority" },
		]) {
			const { queries } = await listLinear(issues, { ...input, limit: 1 }, 1);
			expect(queries).toHaveLength(1);
		}
	});

	test("returns what is left when a page reaches past the last Linear issue it can list", async () => {
		const issues = Array.from({ length: 600 }, (_, index) =>
			issue(`ENG-${index}`, {}),
		);
		const { identifiers } = await listLinear(issues, { offset: 470 }, 50);
		expect(identifiers).toHaveLength(30);
		expect(identifiers.at(-1)).toBe("ENG-499");
		await expect(listLinear(issues, { offset: 500 }, 50)).rejects.toThrow(
			"Only the first 500 Linear issues can be listed",
		);
	});

	test("keeps Linear's order when it sorted the issues", async () => {
		const issues = [
			issue("A", { priority: "low" }),
			issue("B", { priority: "urgent" }),
		];
		expect(
			(await listLinear(issues, { sortBy: "priority" })).identifiers,
		).toEqual(["A", "B"]);
	});
});
