import { describe, expect, it } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { archiveOnHost } from "./archive";

function notFound(message: string) {
	return new TRPCClientError(message, {
		result: { error: { data: { code: "NOT_FOUND" } } },
	} as never);
}

function host(archive: (workspaceId: string) => void) {
	const calls: { workspaceId: string; source: string }[] = [];
	return {
		calls,
		client: {
			workspace: {
				archive: {
					mutate: async (input: { workspaceId: string; source: string }) => {
						archive(input.workspaceId);
						calls.push(input);
						return { success: true as const, archivedAt: 1 };
					},
				},
			},
		} as never,
	};
}

describe("archiveOnHost", () => {
	it("archives through workspace.archive, never delete", async () => {
		const { client, calls } = host(() => {});
		expect(await archiveOnHost(client, ["a"])).toEqual([
			{ id: "a", status: "deleted", warnings: [] },
		]);
		expect(calls).toEqual([{ workspaceId: "a", source: "tools" }]);
	});

	it("reports each id on its own", async () => {
		const { client } = host((id) => {
			if (id === "missing") throw notFound("Workspace not found: missing");
			if (id === "gone") {
				throw notFound("This workspace has already been deleted.");
			}
		});
		expect(await archiveOnHost(client, ["missing", "gone", "ok"])).toEqual([
			{ id: "missing", status: "not_found" },
			{
				id: "gone",
				status: "failed",
				reason: "This workspace has already been deleted.",
			},
			{ id: "ok", status: "deleted", warnings: [] },
		]);
	});

	it("does not fall back to delete on a host too old to archive", async () => {
		const { client } = host(() => {
			throw notFound('No "mutation"-procedure on path "workspace.archive"');
		});
		const [outcome] = await archiveOnHost(client, ["a"]);
		expect(outcome).toMatchObject({ id: "a", status: "failed" });
		expect((outcome as { reason: string }).reason).toContain("too old");
	});
});
