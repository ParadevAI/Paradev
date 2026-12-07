import { beforeEach, expect, test } from "bun:test";
import type { z } from "zod";
import type { ToolContext } from "../../context";
import { workspacesCreate } from "./create";

type Input = z.input<typeof workspacesCreate.input>;

let request: { procedure: string; input: unknown } | undefined;
let chatSetting: boolean | undefined;
let cloudAvailable = true;

const recordHost = (procedure: string) => ({
	mutate: async (input: unknown) => {
		request = { procedure, input };
		return { workspace: { id: "ws-1" }, agents: [] };
	},
});

const ctx = {
	organizationId: "org-1",
	api: {
		userSettings: {
			get: {
				query: async () => {
					if (chatSetting === undefined) throw new Error("API down");
					return { experimentalChat: chatSetting };
				},
			},
		},
		cloudWorkspace: {
			available: { query: async () => ({ available: cloudAvailable }) },
			create: {
				mutate: async (input: unknown) => {
					request = { procedure: "cloudWorkspace.create", input };
					return { id: "ws-cloud" };
				},
			},
		},
		environment: {
			list: {
				query: async () => [
					{ id: "env-1", name: "main", repositories: [{ id: "repo-1" }] },
				],
			},
		},
	},
	host: async () => ({
		workspaces: {
			create: recordHost("workspaces.create"),
			createLocal: recordHost("workspaces.createLocal"),
			createSession: recordHost("workspaces.createSession"),
		},
	}),
} as unknown as ToolContext;

const run = (input: Input) =>
	workspacesCreate.run(workspacesCreate.input.parse(input), ctx);

const local: Input = {
	hostId: "host",
	projectId: "9f1ca3e7-df91-43a1-bfa2-b4f9ac14aeb0",
	name: "local",
	checkout: "local",
};

beforeEach(() => {
	request = undefined;
	chatSetting = undefined;
	cloudAvailable = true;
});

test("uses a procedure older hosts cannot silently reinterpret for a local checkout", async () => {
	await run(local);
	expect(request?.procedure).toBe("workspaces.createLocal");
	expect(request?.input).toMatchObject({ checkout: "local" });
});

test("keeps ordinary worktrees on the existing endpoint", async () => {
	await run({ ...local, checkout: undefined, branch: "feature" });
	expect(request?.procedure).toBe("workspaces.create");
});

test.each([
	"branch",
	"pr",
	"baseBranch",
] as const)("rejects local plus %s before calling the host", async (field) => {
	await expect(
		run({ ...local, [field]: field === "pr" ? 12 : "feature" }),
	).rejects.toThrow("cannot be combined");
	expect(request).toBeUndefined();
});

test("requires projectId or session on a host before calling it", async () => {
	await expect(run({ hostId: "host", name: "scratch" })).rejects.toThrow(
		"`session: true`",
	);
	expect(request).toBeUndefined();
});

test("creates a session when asked for one, and refuses project fields on it", async () => {
	await expect(
		run({ hostId: "host", session: true, checkout: "local" }),
	).rejects.toThrow("requires `projectId`");
	await expect(
		run({ ...local, checkout: undefined, session: true }),
	).rejects.toThrow("cannot be combined");
	expect(request).toBeUndefined();
	await run({ hostId: "host", name: "scratch", session: true });
	expect(request?.procedure).toBe("workspaces.createSession");
});

test("launches agents as terminals when the chat setting cannot be read, else as chats", async () => {
	await run({ ...local, agents: [{ agent: "codex", prompt: "b" }] });
	expect(request?.input).toMatchObject({ agents: [{ surface: "terminal" }] });
	chatSetting = true;
	await run({ ...local, agents: [{ agent: "claude", prompt: "a" }] });
	expect(request?.input).toMatchObject({ agents: [{ surface: "chat" }] });
});

test("a cloud workspace starts from baseBranch, or branch for older callers", async () => {
	await run({ baseBranch: "develop", tags: ["fleet"] });
	expect(request?.input).toMatchObject({
		environmentId: "env-1",
		branch: "develop",
		tags: ["fleet"],
	});
	await run({ branch: "main" });
	expect(request?.input).toMatchObject({ branch: "main" });
});

test("refuses host fields and a second agent in the cloud", async () => {
	await expect(run({ command: "ls" })).rejects.toThrow(
		"applies to a workspace on a host",
	);
	await expect(
		run({
			agents: [
				{ agent: "claude", prompt: "a" },
				{ agent: "codex", prompt: "b" },
			],
		}),
	).rejects.toThrow("at most one agent");
	expect(request).toBeUndefined();
});

test("without cloud access the host stays required", async () => {
	cloudAvailable = false;
	await expect(run({ name: "x" })).rejects.toThrow("no cloud workspaces");
	expect(request).toBeUndefined();
});
