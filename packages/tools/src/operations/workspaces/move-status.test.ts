import { describe, expect, test } from "bun:test";
import type { WorkspaceMoveStatus } from "@superset/shared/move-book";
import type { ToolContext } from "../../context";
import { waitForMoveEnd, workspacesMoveStatus } from "./move-status";

const WORKSPACE = "6f0d8f0e-3f0b-4c57-9a55-0f2f3f1c9a11";

describe("workspaces_move_status", () => {
	test("reports the newest move of the workspace", async () => {
		const ctx = {
			api: {
				workspaceMove: {
					latest: {
						query: async () => ({
							id: "move-1",
							isMine: true,
							status: "partial",
							error: null,
							fromWorkspaceId: WORKSPACE,
							toWorkspaceId: "cloud-1",
							toHostId: null,
							branch: "superset/teleport-1234abcd",
							chats: { total: 2, ready: 1, failed: 1 },
							createdAt: 1,
						}),
					},
				},
			},
		} as unknown as ToolContext;
		const input = workspacesMoveStatus.input.parse({ id: WORKSPACE });

		const move = await workspacesMoveStatus.run(input, ctx);

		expect(move).toMatchObject({ workspaceMoveId: "move-1", toHostId: null });
		expect(workspacesMoveStatus.summary?.(move, input)).toBe(
			"Move to the cloud, workspace cloud-1 is partial (1/2 chats moved)",
		);
	});

	test("says so when the workspace never moved", async () => {
		const ctx = {
			api: { workspaceMove: { latest: { query: async () => null } } },
		} as unknown as ToolContext;

		await expect(
			workspacesMoveStatus.run(
				workspacesMoveStatus.input.parse({ id: WORKSPACE }),
				ctx,
			),
		).rejects.toThrow(`You have not moved workspace ${WORKSPACE}`);
	});
});

describe("waitForMoveEnd", () => {
	test("reads until the move leaves pending and moving", async () => {
		const seen: { status: WorkspaceMoveStatus }[] = [
			{ status: "pending" },
			{ status: "moving" },
			{ status: "ready" },
		];
		let reads = 0;

		const move = await waitForMoveEnd({
			first: seen[0] as (typeof seen)[number],
			read: async () => seen[++reads] ?? { status: "ready" },
			timeoutSeconds: 5,
			pollMs: 1,
		});

		expect(move).toEqual({ status: "ready" });
		expect(reads).toBe(2);
	});

	test("reads again before a timeout that is shorter than the poll interval", async () => {
		const move = await waitForMoveEnd({
			first: { status: "moving" as WorkspaceMoveStatus },
			read: async () => ({ status: "ready" as WorkspaceMoveStatus }),
			timeoutSeconds: 0.01,
			pollMs: 60_000,
		});

		expect(move).toEqual({ status: "ready" });
	});

	test("gives up with the status it last saw", async () => {
		await expect(
			waitForMoveEnd({
				first: { status: "moving" as WorkspaceMoveStatus },
				read: async () => ({ status: "moving" as WorkspaceMoveStatus }),
				timeoutSeconds: 0.01,
				pollMs: 2,
			}),
		).rejects.toThrow("Timed out after 0.01s; the move is moving");
	});
});
