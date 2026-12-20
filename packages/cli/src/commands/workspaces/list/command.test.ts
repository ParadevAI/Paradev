import { describe, expect, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import { workspaceLinks } from "../../../lib/open-url";
import listCommand from "./command";

const HOST_WORKSPACE_ID = "b502bf30-8693-4815-be65-795035e0ce5f";
const CLOUD_WORKSPACE_ID = "6f1c2a52-9f4e-4d55-9a0c-2a5f3c1b7d10";
const ARCHIVED_ID = "0d6a1f6e-5d0b-4b8e-9f3a-6c1e2b7a9d41";
const DELETED_ID = "7e2c4b1a-3f5d-4a6e-8b9c-1d2e3f4a5b6c";

withLocalHostService("org-1", {
	"workspace.list": (input) => {
		const live = {
			id: HOST_WORKSPACE_ID,
			name: "ludicrous-candytuft",
			branch: "setup",
			projectId: "proj-1",
			projectName: "Paradev",
			tags: [],
			archiveReason: null,
		};
		if (
			!(input as { includeUserArchived?: boolean } | undefined)
				?.includeUserArchived
		) {
			return [live];
		}
		return [
			live,
			{ ...live, id: ARCHIVED_ID, archiveReason: "user" },
			{ ...live, id: DELETED_ID, archiveReason: "deleted" },
		];
	},
});

function invoke(options: {
	local?: boolean;
	archived?: boolean;
	limit?: number;
}) {
	return listCommand.run({
		ctx: {
			api: {
				cloudWorkspace: {
					available: { query: async () => ({ available: true }) },
					list: {
						query: async () => [
							{
								id: CLOUD_WORKSPACE_ID,
								name: "cloud-one",
								branch: "main",
								status: "awake",
								createdAt: "2026-12-02T00:00:00.000Z",
							},
							{
								id: "older",
								name: "cloud-two",
								branch: "main",
								status: "asleep",
								createdAt: "2026-12-01T00:00:00.000Z",
							},
						],
					},
				},
			},
			config: { organizationId: "org-1" },
			bearer: "bearer",
		} as never,
		args: {} as never,
		options: options as never,
		signal: new AbortController().signal,
	}) as Promise<Array<Record<string, unknown>>>;
}

describe("workspaces list", () => {
	test("each host workspace carries its desktop and web links", async () => {
		const [row] = await invoke({ local: true });
		expect(row).toMatchObject({
			id: HOST_WORKSPACE_ID,
			...workspaceLinks(HOST_WORKSPACE_ID),
		});
	});

	test("each cloud workspace carries its desktop and web links", async () => {
		const [row] = await invoke({});
		expect(row).toMatchObject({
			id: CLOUD_WORKSPACE_ID,
			status: "awake",
			...workspaceLinks(CLOUD_WORKSPACE_ID),
		});
	});

	test("--limit keeps the newest workspaces", async () => {
		const rows = await invoke({ limit: 1 });
		expect(rows.map((row) => row.id)).toEqual([CLOUD_WORKSPACE_ID]);
	});

	test("--archived lists only the host's user-archived workspaces", async () => {
		const rows = await invoke({ local: true, archived: true });
		expect(rows.map((row) => row.id)).toEqual([ARCHIVED_ID]);
	});
});
