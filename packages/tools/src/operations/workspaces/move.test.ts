import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { workspacesMove } from "./move";

const WORKSPACE = "workspace-1";

function environment(id: string, fullName: string) {
	return { id, name: id, repositories: [{ fullName }] };
}

function context({
	environments = [environment("env-web", "acme/web")],
	moveWorkspace = async () => ({ workspaceMoveId: "move-1" }),
}: {
	environments?: ReturnType<typeof environment>[];
	moveWorkspace?: (input: unknown) => Promise<{ workspaceMoveId: string }>;
} = {}) {
	const sent: unknown[] = [];
	const host = {
		workspace: {
			list: { query: async () => [{ id: WORKSPACE, projectId: "project-1" }] },
		},
		project: {
			list: {
				query: async () => [
					{ id: "project-1", repoOwner: "Acme", repoName: "web" },
				],
			},
		},
		teleport: {
			moveWorkspace: {
				mutate: async (input: unknown) => {
					sent.push(input);
					return moveWorkspace(input);
				},
			},
		},
	};
	const ctx = {
		organizationId: "org",
		api: { environment: { list: { query: async () => environments } } },
		host: async () => host,
	} as unknown as ToolContext;
	return { ctx, sent };
}

function run(ctx: ToolContext, input: Record<string, unknown>) {
	return workspacesMove.run(
		workspacesMove.input.parse({
			id: WORKSPACE,
			hostId: "laptop",
			confirm: true,
			...input,
		}),
		ctx,
	);
}

describe("workspaces_move", () => {
	test("moves to the only environment that opens the workspace's repository", async () => {
		const { ctx, sent } = context({
			environments: [
				environment("env-api", "acme/api"),
				environment("env-web", "acme/web"),
			],
		});

		const moved = await run(ctx, { to: "Cloud", machineSize: "large" });

		expect(sent).toEqual([
			{
				workspaceId: WORKSPACE,
				destination: {
					kind: "cloud",
					environmentId: "env-web",
					machineSize: "large",
				},
				turnGraceMs: 120_000,
			},
		]);
		expect(moved.workspaceMoveId).toBe("move-1");
	});

	test("asks for the environment when several open the repository", async () => {
		const { ctx, sent } = context({
			environments: [
				environment("env-web", "acme/web"),
				environment("env-web-gpu", "acme/web"),
			],
		});

		await expect(run(ctx, { to: "cloud" })).rejects.toMatchObject({
			message: "Several environments open Acme/web; pass environment",
			hint: "Use one of: env-web (env-web), env-web-gpu (env-web-gpu)",
		});
		expect(sent).toEqual([]);
	});

	test("refuses an environment that the organization does not have", async () => {
		const { ctx, sent } = context();

		await expect(
			run(ctx, { to: "cloud", environment: "env-gone" }),
		).rejects.toThrow("No environment env-gone with repositories");
		expect(sent).toEqual([]);
	});

	test("moves to another computer without reading environments", async () => {
		const { ctx, sent } = context({ environments: [] });

		await run(ctx, { to: "desktop", name: "Checkout fix" });

		expect(sent).toEqual([
			{
				workspaceId: WORKSPACE,
				name: "Checkout fix",
				destination: { kind: "computer", hostId: "desktop" },
				turnGraceMs: 120_000,
			},
		]);
	});

	test("refuses cloud options and the same host for a move to a computer", async () => {
		const { ctx, sent } = context();

		await expect(
			run(ctx, { to: "desktop", environment: "env-web" }),
		).rejects.toThrow("`environment` applies to a move to the cloud");
		await expect(run(ctx, { to: "laptop" })).rejects.toThrow(
			"The workspace is already on that host",
		);
		expect(sent).toEqual([]);
	});

	test("refuses a workspace that is in the cloud", async () => {
		const { ctx, sent } = context();

		await expect(
			run(ctx, { hostId: "cloud", to: "desktop" }),
		).rejects.toMatchObject({
			message: "A cloud workspace does not move with this tool",
			hint: "Move a cloud workspace to a computer from the desktop app",
		});
		expect(sent).toEqual([]);
	});

	test("asks the host to continue the agents with the note, and says when it cannot", async () => {
		const { ctx, sent } = context();

		const moved = await run(ctx, {
			to: "desktop",
			continueWith: "Run the tests",
		});

		expect(sent).toEqual([
			{
				workspaceId: WORKSPACE,
				destination: { kind: "computer", hostId: "desktop" },
				resumeStopped: true,
				continuationNote: "Run the tests",
				turnGraceMs: 120_000,
			},
		]);
		expect(moved.continues).toBe(false);
		expect(
			workspacesMove.summary?.(
				moved,
				workspacesMove.input.parse({
					id: WORKSPACE,
					hostId: "laptop",
					to: "desktop",
					continue: true,
					confirm: true,
				}),
			),
		).toContain("Its agents will not continue there");
	});

	test("takes no move that the person did not agree to", () => {
		expect(
			workspacesMove.input.safeParse({
				id: WORKSPACE,
				hostId: "laptop",
				to: "cloud",
			}).success,
		).toBe(false);
	});

	test("tells the person to update a host that cannot move workspaces", async () => {
		const { ctx } = context({
			moveWorkspace: async () => {
				throw new Error('No procedure found on path "teleport.moveWorkspace"');
			},
		});

		await expect(run(ctx, { to: "desktop" })).rejects.toMatchObject({
			message: "Host laptop cannot move workspaces",
			hint: "Update Paradev on that computer",
		});
	});
});
