import { describe, expect, test } from "bun:test";
import type { HostClient, ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { sessionsMove } from "./move";

const FROM = "00000000-0000-4000-8000-000000000001";
const TO = "00000000-0000-4000-8000-000000000002";
const CHAT = "00000000-0000-4000-8000-000000000003";

function context(moveChat: (input: unknown) => unknown) {
	const hosts: Array<[string, string | undefined]> = [];
	const host = {
		teleport: {
			moveChat: { mutate: async (input: unknown) => moveChat(input) },
		},
	} as unknown as HostClient;
	const ctx: ToolContext = {
		organizationId: "org-1",
		api: {} as ToolContext["api"],
		workspaceHost: async (workspaceId, hostId) => {
			hosts.push([workspaceId, hostId]);
			return host;
		},
		host: async () => host,
	};
	return { ctx, hosts };
}

const run = (ctx: ToolContext, input: Record<string, unknown>) =>
	sessionsMove.run(
		sessionsMove.input.parse({
			workspaceId: FROM,
			sessionId: CHAT,
			toWorkspaceId: TO,
			confirm: true,
			...input,
		}),
		ctx,
	);

describe("sessions_move", () => {
	test("asks the chat's host to move it, with the note and the grace time", async () => {
		const sent: unknown[] = [];
		const { ctx, hosts } = context((input) => {
			sent.push(input);
			return { workspaceMoveId: "move-1", resumesStopped: true };
		});

		const moved = await run(ctx, {
			hostId: "laptop",
			toHostId: "desktop",
			continueWith: " Open the PR ",
		});

		expect(hosts).toEqual([[FROM, "laptop"]]);
		expect(sent).toEqual([
			{
				workspaceId: FROM,
				chatSessionId: CHAT,
				toWorkspaceId: TO,
				toHostId: "desktop",
				resumeStopped: true,
				continuationNote: "Open the PR",
				turnGraceMs: 120_000,
			},
		]);
		expect(moved).toEqual({
			workspaceMoveId: "move-1",
			sessionId: CHAT,
			fromWorkspaceId: FROM,
			toWorkspaceId: TO,
			continues: true,
		});
	});

	test("refuses the workspace the chat is in, and a move that the person did not agree to", async () => {
		const { ctx, hosts } = context(() => ({}));

		await expect(run(ctx, { toWorkspaceId: FROM })).rejects.toThrow(
			"already in that workspace",
		);
		expect(hosts).toEqual([]);
		expect(
			sessionsMove.input.safeParse({
				workspaceId: FROM,
				sessionId: CHAT,
				toWorkspaceId: TO,
			}).success,
		).toBe(false);
	});

	test("tells the person to update a host that cannot move a chat", async () => {
		const { ctx } = context(() => {
			throw new Error('No procedure found on path "teleport.moveChat"');
		});

		const error = await run(ctx, {}).catch((caught: unknown) => caught);

		expect(error).toBeInstanceOf(ToolError);
		expect((error as ToolError).hint).toBe("Update Paradev on that computer");
	});
});
