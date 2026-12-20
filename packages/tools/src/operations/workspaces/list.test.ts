import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { workspacesList } from "./list";

function cloudRow(name: string, createdAt: string, updatedAt = createdAt) {
	return {
		id: `id-${name}`,
		name,
		branch: `branch-${name}`,
		status: "asleep",
		prompt: "x".repeat(4000),
		createdAt: new Date(createdAt),
		updatedAt: new Date(updatedAt),
	};
}

const ROWS = [
	cloudRow("beta", "2026-12-02", "2026-12-20"),
	cloudRow("alpha", "2026-12-03"),
	cloudRow("gamma", "2026-12-01", "2026-12-10"),
];

const cloudContext = {
	organizationId: "org",
	api: {
		cloudWorkspace: {
			available: { query: async () => ({ available: true }) },
			list: { query: async () => ROWS },
		},
	},
} as unknown as ToolContext;

function hostContext(rows: unknown[]) {
	return {
		organizationId: "org",
		host: async () => ({ workspace: { list: { query: async () => rows } } }),
	} as unknown as ToolContext;
}

async function names(input: Record<string, unknown>, ctx = cloudContext) {
	const rows = await workspacesList.run(workspacesList.input.parse(input), ctx);
	return (rows as { name: string }[]).map((row) => row.name);
}

describe("workspaces_list paging", () => {
	it("lists newest first by default, with every key", async () => {
		expect(await names({})).toEqual(["alpha", "beta", "gamma"]);
		const [row] = await workspacesList.run(
			workspacesList.input.parse({}),
			cloudContext,
		);
		expect(Object.keys(row as object)).toEqual(Object.keys(ROWS[0] as object));
	});

	it("sorts by updatedAt or name, and honours sortOrder", async () => {
		expect(await names({ sortBy: "updatedAt" })).toEqual([
			"beta",
			"gamma",
			"alpha",
		]);
		expect(await names({ sortBy: "name" })).toEqual(["alpha", "beta", "gamma"]);
		expect(await names({ sortOrder: "asc" })).toEqual([
			"gamma",
			"beta",
			"alpha",
		]);
	});

	it("applies offset and limit after sorting", async () => {
		expect(await names({ limit: 2 })).toEqual(["alpha", "beta"]);
		expect(await names({ offset: 1, limit: 1 })).toEqual(["beta"]);
		expect(await names({ offset: 5 })).toEqual([]);
	});

	it("pages a host's workspaces too", async () => {
		const ctx = hostContext([
			{ ...cloudRow("old", "2026-01-01"), tags: [] },
			{ ...cloudRow("new", "2026-06-01"), tags: [] },
		]);
		expect(await names({ hostId: "host", limit: 1 }, ctx)).toEqual(["new"]);
	});
});

describe("workspaces_list fields", () => {
	it("keeps only the named keys, in the order asked", async () => {
		const rows = await workspacesList.run(
			workspacesList.input.parse({ fields: ["status", "id"], limit: 1 }),
			cloudContext,
		);
		expect(rows).toEqual([{ status: "asleep", id: "id-alpha" }]);
	});

	it("rejects a field that no row has", async () => {
		await expect(
			workspacesList.run(
				workspacesList.input.parse({ fields: ["nmae"] }),
				cloudContext,
			),
		).rejects.toThrow("Unknown field: nmae");
	});
});
