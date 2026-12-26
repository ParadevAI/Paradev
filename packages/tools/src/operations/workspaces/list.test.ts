import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { workspacesList } from "./list";

const cloudRows = ["one", "two", "three"].map((name) => ({
	id: `id-${name}`,
	name,
	branch: `branch-${name}`,
	status: "asleep",
	prompt: "x".repeat(4000),
}));

const cloudContext = {
	organizationId: "org",
	api: {
		cloudWorkspace: {
			available: { query: async () => ({ available: true }) },
			list: { query: async () => cloudRows },
		},
	},
} as unknown as ToolContext;

const hostContext = {
	organizationId: "org",
	host: async () => ({
		workspace: {
			list: {
				query: async () =>
					cloudRows.map(({ prompt: _prompt, ...row }) => ({
						...row,
						tags: [],
					})),
			},
		},
	}),
} as unknown as ToolContext;

function list(input: Record<string, unknown>, ctx: ToolContext) {
	return workspacesList.run(workspacesList.input.parse(input), ctx) as Promise<
		Record<string, unknown>[]
	>;
}

describe("workspaces_list", () => {
	it("leaves the launch prompt out of cloud rows", async () => {
		const rows = await list({}, cloudContext);
		expect(rows).toHaveLength(3);
		for (const row of rows) expect(row).not.toHaveProperty("prompt");
		expect(rows[0]).toEqual({
			id: "id-one",
			name: "one",
			branch: "branch-one",
			status: "asleep",
		});
	});

	it("keeps the first `limit` rows after the filters, in order", async () => {
		expect((await list({ limit: 2 }, cloudContext)).map((r) => r.name)).toEqual(
			["one", "two"],
		);
		expect(
			(await list({ search: "t", limit: 1 }, cloudContext)).map((r) => r.name),
		).toEqual(["two"]);
		expect(
			(await list({ hostId: "host", limit: 1 }, hostContext)).map(
				(r) => r.name,
			),
		).toEqual(["one"]);
	});
});
