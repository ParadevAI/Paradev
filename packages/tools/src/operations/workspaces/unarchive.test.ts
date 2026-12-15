import { describe, expect, it } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { workspacesUnarchive } from "./unarchive";

function notFound(message: string) {
	return new TRPCClientError(message, {
		result: { error: { data: { code: "NOT_FOUND" } } },
	} as never);
}

function hostContext(
	row: { archivedAt: number | null; archiveReason: string | null } | Error,
	unarchive: () => Promise<unknown> = async () => ({ success: true }),
) {
	const restored: string[] = [];
	const ctx = {
		organizationId: "org",
		host: async () => ({
			workspace: {
				get: {
					query: async () => {
						if (row instanceof Error) throw row;
						return row;
					},
				},
				unarchive: {
					mutate: async ({ workspaceId }: { workspaceId: string }) => {
						await unarchive();
						restored.push(workspaceId);
					},
				},
			},
		}),
	} as unknown as ToolContext;
	return { ctx, restored };
}

function run(ctx: ToolContext) {
	return workspacesUnarchive.run(
		workspacesUnarchive.input.parse({ hostId: "host", id: "ws" }),
		ctx,
	);
}

describe("workspaces_unarchive on a host", () => {
	it("restores a user-archived workspace", async () => {
		const { ctx, restored } = hostContext({
			archivedAt: 1,
			archiveReason: "user",
		});
		expect(await run(ctx)).toEqual({ id: "ws", unarchived: true });
		expect(restored).toEqual(["ws"]);
	});

	it("reports a live workspace as not archived", async () => {
		const { ctx, restored } = hostContext({
			archivedAt: null,
			archiveReason: null,
		});
		expect(await run(ctx)).toEqual({ id: "ws", unarchived: false });
		expect(restored).toEqual([]);
	});

	it("refuses a deleted workspace", async () => {
		const { ctx, restored } = hostContext({
			archivedAt: 1,
			archiveReason: "deleted",
		});
		const error = await run(ctx).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ToolError);
		expect((error as ToolError).message).toContain("cannot be restored");
		expect(restored).toEqual([]);
	});

	it("names the host when it is too old to restore", async () => {
		const { ctx } = hostContext(
			{ archivedAt: 1, archiveReason: "user" },
			async () => {
				throw notFound('No "mutation"-procedure on path "workspace.unarchive"');
			},
		);
		const error = await run(ctx).catch((caught: unknown) => caught);
		expect((error as ToolError).message).toBe(
			"Host host is too old to restore archived workspaces",
		);
	});
});
