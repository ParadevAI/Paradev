import { expect, test } from "bun:test";
import type { McpToolContext } from "../../tool-context";
import { mcpWorkspacesList } from "./list";

const START = Date.parse("2026-01-01T00:00:00Z");
const hoursAfterStart = (hours: number) => new Date(START + hours * 3_600_000);

const cloudRow = (index: number) => ({
	id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
	organizationId: "00000000-0000-4000-8000-00000000000a",
	name: "n".repeat(100),
	branch: "b".repeat(100),
	baseBranch: "main",
	provider: "vercel",
	providerSandboxId: "sandbox",
	sandboxUrl: "https://sandbox.example.com",
	status: "asleep",
	visibility: "org",
	environmentId: "00000000-0000-4000-8000-00000000000b",
	bootAgentCredentialDigest: "digest",
	description: "d".repeat(5000),
	prompt: "p".repeat(5000),
	sandboxSessionId: "session",
	createdByUserId: "user",
	createdBy: { userId: "user", name: "Ada", image: "https://example.com/a" },
	tags: [],
	agentStatusAt: hoursAfterStart(index),
	createdAt: hoursAfterStart(0),
	updatedAt: hoursAfterStart(2000 - index),
});

const contextWith = (rows: unknown[]) =>
	({
		userId: "user",
		organizationId: "org",
		api: {
			cloudWorkspace: {
				available: { query: async () => ({ available: true }) },
				list: { query: async () => rows },
			},
		},
		host: async () => ({ workspace: { list: { query: async () => rows } } }),
	}) as unknown as McpToolContext;

const list = (input: Record<string, unknown>, rows: unknown[]) =>
	mcpWorkspacesList.run(
		mcpWorkspacesList.input.parse(input),
		contextWith(rows),
	) as Promise<unknown>;

const sentLength = (listed: unknown) =>
	JSON.stringify({ text: JSON.stringify(listed, null, 2), structured: listed })
		.length;

test("stays small enough for chat hosts however many workspaces there are", async () => {
	const rows = Array.from({ length: 1000 }, (_, index) => cloudRow(index));
	const byDefault = await list({}, rows);
	const atMost = await list({ limit: 1000 }, rows);

	expect(byDefault).toHaveProperty("result.length", 50);
	expect(sentLength(byDefault)).toBeLessThan(150_000);
	expect(atMost).toHaveProperty("result.length", 100);
	expect(sentLength(atMost)).toBeLessThan(300_000);
});

test("lists the user's own cloud workspaces, and everyone's with scope all", async () => {
	const own = cloudRow(1);
	const others = [2, 3].map((index) => ({
		...cloudRow(index),
		createdByUserId: "teammate",
	}));

	expect(await list({}, [own, ...others])).toMatchObject({
		total: 1,
		note: expect.stringContaining("leaves out 2"),
		result: [{ id: own.id }],
	});
	expect(await list({ scope: "all" }, [own, ...others])).toHaveLength(3);
});

test("pages from the most recently active workspace to the least", async () => {
	const rows = [1, 3, 2].map(cloudRow);

	expect(await list({ limit: 2 }, rows)).toMatchObject({
		total: 3,
		note: expect.stringContaining("Pass offset 2"),
		result: [{ id: rows[1]?.id }, { id: rows[2]?.id }],
	});
	expect(await list({ limit: 2, offset: 2 }, rows)).toMatchObject({
		total: 3,
		note: "1 of 3 workspaces.",
		result: [{ id: rows[0]?.id }],
	});
});

test("leaves sandbox internals out of cloud rows, and cuts long descriptions", async () => {
	expect(await list({}, [cloudRow(1)])).toEqual([
		{
			id: "00000000-0000-4000-8000-000000000001",
			name: "n".repeat(100),
			branch: "b".repeat(100),
			baseBranch: "main",
			description: "d".repeat(500),
			status: "asleep",
			visibility: "org",
			environmentId: "00000000-0000-4000-8000-00000000000b",
			createdBy: { userId: "user", name: "Ada" },
			tags: [],
			agentStatusAt: hoursAfterStart(1),
			createdAt: hoursAfterStart(0),
			updatedAt: hoursAfterStart(1999),
		},
	]);
});

test("orders a host's workspaces by agent activity, not by the last rename", async () => {
	const hostRow = (id: string, activeHour: number, renamedHour: number) => ({
		id,
		name: id,
		branch: id,
		worktreePath: `/worktrees/${id}`,
		createdByUserId: "teammate",
		updatedAt: hoursAfterStart(renamedHour),
		lastActivityAt: hoursAfterStart(activeHour).getTime(),
	});
	const idle = hostRow("idle", 1, 9);
	const active = hostRow("active", 5, 0);

	expect(await list({ hostId: "host" }, [idle, active])).toEqual([
		active,
		idle,
	]);
});
