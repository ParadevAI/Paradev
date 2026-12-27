import { describe, expect, it } from "bun:test";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { workspacesDelete } from "./delete";

function hostContext(
	remove: (id: string) => Promise<{ found: boolean; warnings: string[] }>,
): ToolContext {
	return {
		organizationId: "org",
		host: async () => ({
			workspace: {
				delete: { mutate: ({ id }: { id: string }) => remove(id) },
				get: { query: async () => ({}) },
			},
		}),
	} as unknown as ToolContext;
}

describe("workspaces_delete", () => {
	it("fails with the report when no workspace was archived", async () => {
		const run = workspacesDelete.run(
			workspacesDelete.input.parse({ hostId: "host", id: "main-ws" }),
			hostContext(async () => {
				throw new Error("main workspaces cannot be deleted");
			}),
		);
		const error = await run.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ToolError);
		expect((error as ToolError).data).toEqual({
			deleted: [],
			notFound: [],
			failed: [{ id: "main-ws", reason: "main workspaces cannot be deleted" }],
			warnings: [],
		});
	});

	it("reports a partial archive without failing", async () => {
		const report = await workspacesDelete.run(
			workspacesDelete.input.parse({ hostId: "host", ids: ["a", "b"] }),
			hostContext(async (id) => ({ found: id === "a", warnings: [] })),
		);
		expect(report).toEqual({
			deleted: ["a"],
			notFound: ["b"],
			failed: [],
			warnings: [],
		});
	});

	it("lists the ids whose branch was deleted", async () => {
		const ctx = {
			organizationId: "org",
			host: async () => ({
				workspace: {
					delete: {
						mutate: async ({ id }: { id: string }) => ({
							found: true,
							warnings: [],
							branchDeleted: id === "a",
						}),
					},
					get: { query: async () => ({}) },
				},
			}),
		} as unknown as ToolContext;
		const report = await workspacesDelete.run(
			workspacesDelete.input.parse({
				hostId: "host",
				ids: ["a", "b"],
				deleteBranch: true,
			}),
			ctx,
		);
		expect(report.deleted).toEqual(["a", "b"]);
		expect(report.branchesDeleted).toEqual(["a"]);
	});

	it("rejects deleteBranch for cloud workspaces before deleting", async () => {
		const ctx = {
			organizationId: "org",
			api: {
				cloudWorkspace: {
					delete: {
						mutate: async () => {
							throw new Error("must not be called");
						},
					},
				},
			},
		} as unknown as ToolContext;
		const error = await workspacesDelete
			.run(workspacesDelete.input.parse({ id: "a", deleteBranch: true }), ctx)
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ToolError);
		expect((error as ToolError).message).toContain(
			"only applies to workspaces on a host",
		);
	});
});
