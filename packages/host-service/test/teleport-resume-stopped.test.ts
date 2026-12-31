import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
	type ChatRuntime,
	FakeHarness,
	type FakeHarnessScript,
	type HarnessFactoryOptions,
} from "@superset/chat-runtime";
import {
	createTestRuntime,
	toolCall,
	turn,
	waitFor,
} from "@superset/chat-runtime/testing";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../src/db";
import * as schema from "../src/db/schema";
import { claudeSessionPath } from "../src/terminal-agents/harness-sessions/claude";
import { teleportRouter } from "../src/trpc/router/teleport/teleport";
import { resumeStoppedTerminals } from "../src/trpc/router/teleport/terminal-sessions";
import type { HostServiceContext } from "../src/types";
import { createGitFixture, type GitFixture } from "./helpers/git-fixture";

type Turns = FakeHarnessScript["turns"];
type Chat = { chatSessionId: string; harnessSessionId: string };

/** Reports `idle` when its turn is cancelled, as a real agent does. */
class StoppableHarness extends FakeHarness {
	cancelled = 0;
	private ended = false;

	override cancelTurn(): void {
		this.cancelled += 1;
		super.cancelTurn();
		this.emit({ kind: "session", session: { status: "idle" } });
	}

	endTurn(): void {
		if (this.ended) return;
		this.ended = true;
		this.emit({
			kind: "turn",
			turn: turn("t1", { status: "completed", completedAtMs: 2 }),
		});
		this.emit({ kind: "session", session: { status: "idle" } });
	}

	startTask(kind: "subagent" | "process"): void {
		this.emit({
			kind: "session",
			session: {
				backgroundTasks: [
					{
						id: "task",
						kind,
						name: "explore",
						canStop: true,
						startedAtMs: 1,
					},
				],
			},
		});
	}
}

type Host = {
	db: HostDb;
	runtime: ChatRuntime;
	harnesses: StoppableHarness[];
	caller: ReturnType<typeof teleportRouter.createCaller>;
	/** A caller whose requests end when `signal` aborts, as a move's own calls do. */
	callerFor: (
		signal: AbortSignal,
	) => ReturnType<typeof teleportRouter.createCaller>;
	repo: GitFixture;
	workspaceId: string;
};

const NEVER_ENDS: Turns[number] = [
	{ kind: "session", session: { status: "running" } },
	{ kind: "turn", turn: turn("t1") },
];
const ENDS: Turns[number] = [
	{ kind: "session", session: { status: "running" } },
	{ kind: "turn", turn: turn("t2") },
	{
		kind: "turn",
		turn: turn("t2", { status: "completed", completedAtMs: 2 }),
	},
	{ kind: "session", session: { status: "idle" } },
];
const ENVIRONMENT_ID = "11111111-1111-4111-8111-111111111111";

const scratch = realpathSync(mkdtempSync(join(tmpdir(), "teleport-test-")));
const claudeDir = join(scratch, "claude");
const remote = join(scratch, "remote.git");
const pushesToRemote = join(scratch, "ssh.sh");
const bundles = new Map<string, Buffer>();
const uploaded = new Map<string, { sha256: string; byteLength: number }>();
const hosts: Host[] = [];
const otherRepos: GitFixture[] = [];
let server: ReturnType<typeof Bun.serve>;
let previousHome: string | undefined;

beforeAll(() => {
	previousHome = process.env.SUPERSET_HOME_DIR;
	process.env.SUPERSET_HOME_DIR = join(scratch, "home");
	mkdirSync(claudeDir, { recursive: true });
	execFileSync("git", ["init", "--bare", "--initial-branch=main", remote]);
	writeFileSync(
		pushesToRemote,
		`#!/bin/sh\nexec git-receive-pack "${remote}"\n`,
	);
	chmodSync(pushesToRemote, 0o755);
	server = Bun.serve({
		port: 0,
		async fetch(request) {
			const id = new URL(request.url).pathname.slice(1);
			if (request.method === "PUT") {
				bundles.set(id, Buffer.from(await request.arrayBuffer()));
				return new Response("ok");
			}
			const bundle = bundles.get(id);
			return bundle
				? new Response(new Uint8Array(bundle))
				: new Response("gone", { status: 404 });
		},
	});
});

afterAll(async () => {
	server.stop(true);
	for (const host of hosts) {
		await host.runtime.dispose();
		host.repo.dispose();
	}
	for (const repo of otherRepos) repo.dispose();
	rmSync(scratch, { recursive: true, force: true });
	if (previousHome === undefined) delete process.env.SUPERSET_HOME_DIR;
	else process.env.SUPERSET_HOME_DIR = previousHome;
});

const bundleUrl = (chatSessionId: string) =>
	`http://localhost:${server.port}/${chatSessionId}`;

/** A host with one workspace on `acme/web`, whose pushes go to a local repository. */
async function createHost(
	turns: Turns,
	options: {
		sshCommand?: string;
		api?: Record<string, unknown>;
		/** Runs after the move has recorded which agents are in a turn. */
		whenMoveStarts?: (host: Host) => void;
	} = {},
): Promise<Host> {
	const db = drizzle(new Database(":memory:"), {
		schema,
	}) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../drizzle"),
	});
	const repo = await createGitFixture();
	await repo.git.addRemote("origin", "git@github.com:acme/web.git");
	const workspaceId = randomUUID();
	db.insert(schema.projects)
		.values({ id: "project", repoPath: repo.repoPath })
		.run();
	db.insert(schema.workspaces)
		.values({
			id: workspaceId,
			projectId: "project",
			worktreePath: repo.repoPath,
			branch: "main",
			name: "fixture",
		})
		.run();
	db.insert(schema.hostSettings)
		.values({ id: 1, defaultClaudeConfigDir: claudeDir })
		.run();
	const harnesses: StoppableHarness[] = [];
	const runtime = createTestRuntime({
		harnesses: new Map([
			[
				"claude-acp",
				(launch: HarnessFactoryOptions) => {
					const harness = new StoppableHarness({
						start: [
							{
								kind: "session",
								session: {
									status: "idle",
									harnessSessionId:
										launch.resume?.harnessSessionId ?? randomUUID(),
								},
							},
						],
						turns,
					});
					harnesses.push(harness);
					return harness;
				},
			],
		]),
	});
	const ctx = {
		db,
		isAuthenticated: true,
		organizationId: "org",
		runtime: {
			chat: () => runtime,
			chatSync: { syncSession: async () => {}, follow() {}, forget() {} },
		},
		credentials: {
			getCredentials: async () => {
				options.whenMoveStarts?.(host);
				return {
					env: {
						...(process.env as Record<string, string>),
						GIT_SSH_COMMAND: options.sshCommand ?? pushesToRemote,
					},
				};
			},
			getToken: async () => null,
			credentialRemedy: () => "",
		},
		api: {
			...options.api,
			chatHistory: {
				createTranscriptUpload: {
					mutate: async (input: {
						sessionId: string;
						sha256: string;
						sizeBytes: number;
					}) => {
						uploaded.set(input.sessionId, {
							sha256: input.sha256,
							byteLength: input.sizeBytes,
						});
						return {
							transcriptId: input.sessionId,
							upload: { url: bundleUrl(input.sessionId), headers: {} },
						};
					},
				},
				completeTranscriptUpload: { mutate: async () => ({}) },
			},
		},
	} as unknown as HostServiceContext;
	const host: Host = {
		db,
		runtime,
		harnesses,
		caller: teleportRouter.createCaller(ctx),
		callerFor: (signal) => teleportRouter.createCaller(ctx, { signal }),
		repo,
		workspaceId,
	};
	hosts.push(host);
	return host;
}

const statusOf = (host: Host, chatSessionId: string) =>
	host.runtime.commands.getSession({ sessionId: chatSessionId }).session
		?.status;

/** A chat whose agent has a session file to move. */
async function startChat(host: Host): Promise<Chat> {
	const { sessionId } = host.runtime.commands.createSession({
		commandId: randomUUID(),
		scopeId: host.workspaceId,
		harness: "claude-acp",
		cwd: host.repo.repoPath,
	});
	const session = () => host.runtime.commands.getSession({ sessionId }).session;
	await waitFor(() => Boolean(session()?.harnessSessionId));
	const harnessSessionId = session()?.harnessSessionId ?? "";
	const file = claudeSessionPath(
		{ CLAUDE_CONFIG_DIR: claudeDir },
		host.repo.repoPath,
		harnessSessionId,
	);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify({ type: "user" })}\n`);
	return { chatSessionId: sessionId, harnessSessionId };
}

function send(host: Host, chat: Chat) {
	host.runtime.commands.prompt({
		commandId: randomUUID(),
		sessionId: chat.chatSessionId,
		clientId: randomUUID(),
		content: [{ type: "text", text: "work" }],
	});
}

async function startTurn(host: Host, chat: Chat): Promise<void> {
	send(host, chat);
	await waitFor(() => statusOf(host, chat.chatSessionId) === "running");
}

/** A second workspace on the host, of another project. */
async function addWorkspace(host: Host): Promise<{
	workspaceId: string;
	repo: GitFixture;
}> {
	const repo = await createGitFixture();
	otherRepos.push(repo);
	const workspaceId = randomUUID();
	host.db
		.insert(schema.projects)
		.values({ id: "other-project", repoPath: repo.repoPath })
		.run();
	host.db
		.insert(schema.workspaces)
		.values({
			id: workspaceId,
			projectId: "other-project",
			worktreePath: repo.repoPath,
			branch: "main",
			name: "other",
		})
		.run();
	return { workspaceId, repo };
}

/** What the control plane does at the destination with a prepared chat. */
async function bring(
	destination: Host,
	chat: Chat,
	workspaceId = destination.workspaceId,
	cursor?: { epoch: string; seq: number },
): Promise<void> {
	const bundle = uploaded.get(chat.chatSessionId);
	if (!bundle) throw new Error("The chat was not uploaded");
	await destination.caller.importChat({
		workspaceId,
		chatSessionId: chat.chatSessionId,
		session: {
			harness: "claude-acp",
			harnessSessionId: chat.harnessSessionId,
			title: null,
			epoch: cursor?.epoch ?? "epoch",
			lastSeq: cursor?.seq ?? 0,
		},
		events: [],
		bundle: { url: bundleUrl(chat.chatSessionId), ...bundle },
	});
	await destination.caller.continueChat({ workspaceId, ...chat });
}

async function land(destination: Host, chat: Chat): Promise<void> {
	await bring(destination, chat);
	await waitFor(
		() =>
			destination.runtime.live.get(chat.chatSessionId)?.state.status === "idle",
	);
}

const promptsOf = (host: Host) =>
	host.harnesses.flatMap((harness) => harness.prompted);

const textOf = (prompt: unknown) => JSON.stringify(prompt);

const promptsSentTo = (host: Host, chat: Chat) =>
	host.runtime.live.get(chat.chatSessionId)?.promptsSent ?? 0;

function endsItsTurn(host: Host) {
	for (const harness of host.harnesses) harness.endTurn();
}

const cancelsOf = (host: Host) =>
	host.harnesses.reduce((count, harness) => count + harness.cancelled, 0);

describe("a move of a workspace whose agent is in a turn", () => {
	test("with resumeStopped, an agent that the move stops goes on at the destination and an idle one waits", async () => {
		const source = await createHost([NEVER_ENDS]);
		const working = await startChat(source);
		const idle = await startChat(source);
		await startTurn(source, working);
		writeFileSync(join(source.repo.repoPath, "untracked.txt"), "work");

		const prepared = await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			stopIfBusy: true,
			resumeStopped: true,
			turnGraceMs: 0,
		});

		expect(prepared.continuedChatSessionIds).toEqual([working.chatSessionId]);
		expect(prepared.cutChatSessionIds).toEqual([working.chatSessionId]);
		expect(
			execFileSync(
				"git",
				["-C", remote, "ls-tree", "--name-only", prepared.branch],
				{ encoding: "utf8" },
			),
		).toContain("untracked.txt");
		const destination = await createHost([ENDS]);
		await land(destination, idle);
		expect(promptsOf(destination)).toEqual([]);
		await land(destination, working);
		await waitFor(() => promptsOf(destination).length === 1);
		expect(textOf(promptsOf(destination)[0])).toContain("moved here");
		expect(textOf(promptsOf(destination)[0])).toContain("stopped your turn");

		await destination.caller.continueChat({
			workspaceId: destination.workspaceId,
			...working,
		});
		expect(promptsOf(destination)).toHaveLength(1);
	});

	test("a turn that ends in the grace time is not stopped, and that agent gets the note without the words for a stopped turn", async () => {
		const source = await createHost([NEVER_ENDS], {
			whenMoveStarts: endsItsTurn,
		});
		const working = await startChat(source);
		await startTurn(source, working);
		const prepared = await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			stopIfBusy: true,
			resumeStopped: true,
			turnGraceMs: 2_000,
			continuationNote: "Run the tests, then open the PR.",
		});
		expect(cancelsOf(source)).toBe(0);
		expect(prepared.cutChatSessionIds).toEqual([]);

		const destination = await createHost([ENDS]);
		await land(destination, working);

		await waitFor(() => promptsOf(destination).length === 1);
		const prompt = textOf(promptsOf(destination)[0]);
		expect(prompt).toContain("Run the tests, then open the PR.");
		expect(prompt).not.toContain("stopped your turn");
	});

	test("a new message to an agent that restarted while the move waits cancels the move", async () => {
		let restarted = false;
		let idle: Chat | undefined;
		const source = await createHost([NEVER_ENDS], {
			whenMoveStarts: (host) => {
				const chat = idle;
				if (!chat || restarted) return;
				restarted = true;
				void host.runtime.commands
					.relaunchSession(chat.chatSessionId)
					.then(() => send(host, chat));
			},
		});
		idle = await startChat(source);
		await startTurn(source, idle);
		source.harnesses[0]?.endTurn();
		await waitFor(() => statusOf(source, idle.chatSessionId) === "idle");
		const working = await startChat(source);
		await startTurn(source, working);

		await expect(
			source.caller.prepareWorkspace({
				workspaceId: source.workspaceId,
				stopIfBusy: true,
				turnGraceMs: 2_000,
			}),
		).rejects.toThrow("new message");
		expect(cancelsOf(source)).toBe(0);
		expect(source.harnesses).toHaveLength(3);
	});

	test("a new message while the move waits cancels the move, and no agent is stopped", async () => {
		let working: Chat | undefined;
		const source = await createHost([NEVER_ENDS, NEVER_ENDS], {
			whenMoveStarts: (host) => {
				if (working && promptsSentTo(host, working) === 1) send(host, working);
			},
		});
		working = await startChat(source);
		await startTurn(source, working);

		await expect(
			source.caller.prepareWorkspace({
				workspaceId: source.workspaceId,
				stopIfBusy: true,
				resumeStopped: true,
				turnGraceMs: 2_000,
			}),
		).rejects.toThrow("new message");
		expect(cancelsOf(source)).toBe(0);
		expect(statusOf(source, working.chatSessionId)).toBe("running");
		expect(promptsOf(source)).toHaveLength(1);
	});

	test("a dev server does not block a chat move", async () => {
		const source = await createHost([NEVER_ENDS]);
		const chat = await startChat(source);
		source.harnesses[0]?.startTask("process");
		await waitFor(
			() =>
				source.runtime.live.get(chat.chatSessionId)?.state.backgroundTasks?.[0]
					?.kind === "process",
		);
		const result = await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			chatSessionIds: [chat.chatSessionId],
			stopIfBusy: true,
			turnGraceMs: 0,
		});
		expect(result.chats[0]?.chatSessionId).toBe(chat.chatSessionId);
		expect(result.chats[0]?.snapshot.epoch).toBe(
			source.runtime.journal.cursor(chat.chatSessionId).epoch,
		);
	});
	test("subagents that are still at work after the grace time refuse the move", async () => {
		const source = await createHost([NEVER_ENDS]);
		const chat = await startChat(source);
		source.harnesses[0]?.startTask("subagent");
		await waitFor(
			() =>
				source.runtime.live.get(chat.chatSessionId)?.state.backgroundTasks
					?.length === 1,
		);

		await expect(
			source.caller.prepareWorkspace({
				workspaceId: source.workspaceId,
				stopIfBusy: true,
				turnGraceMs: 0,
			}),
		).rejects.toThrow("subagents");
	});

	test("without resumeStopped, the moved chat waits for a message", async () => {
		const source = await createHost([NEVER_ENDS]);
		const working = await startChat(source);
		await startTurn(source, working);

		await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			stopIfBusy: true,
		});

		const destination = await createHost([ENDS]);
		await land(destination, working);
		expect(promptsOf(destination)).toEqual([]);
	});

	test("without a grace time, a message that waits behind the turn refuses the move, and no agent is stopped", async () => {
		const source = await createHost([NEVER_ENDS, NEVER_ENDS]);
		const working = await startChat(source);
		await startTurn(source, working);
		send(source, working);

		await expect(
			source.caller.prepareWorkspace({
				workspaceId: source.workspaceId,
				stopIfBusy: true,
			}),
		).rejects.toThrow("new message");

		expect(cancelsOf(source)).toBe(0);
		expect(promptsOf(source)).toHaveLength(1);
	});

	test("a move that ends while it waits for a turn stops no agent and pushes nothing", async () => {
		const ended = new AbortController();
		const source = await createHost([NEVER_ENDS], {
			whenMoveStarts: () => ended.abort(new Error("Cancelled")),
		});
		const working = await startChat(source);
		await startTurn(source, working);
		const branches = () =>
			execFileSync("git", ["-C", remote, "branch", "--list"], {
				encoding: "utf8",
			});
		const before = branches();

		await expect(
			source.callerFor(ended.signal).prepareWorkspace({
				workspaceId: source.workspaceId,
				stopIfBusy: true,
				turnGraceMs: 2_000,
			}),
		).rejects.toThrow("Cancelled");

		expect(cancelsOf(source)).toBe(0);
		expect(statusOf(source, working.chatSessionId)).toBe("running");
		expect(branches()).toBe(before);
	});

	test("the agent goes on at the source, with the reason and the note, when the push fails", async () => {
		const source = await createHost([NEVER_ENDS, ENDS], {
			sshCommand: "false",
		});
		const working = await startChat(source);
		await startTurn(source, working);

		const failure = await source.caller
			.prepareWorkspace({
				workspaceId: source.workspaceId,
				stopIfBusy: true,
				resumeStopped: true,
				continuationNote: "Run the tests, then open the PR.",
			})
			.then(
				() => null,
				(error: Error) => error,
			);

		await waitFor(() => promptsOf(source).length === 2);
		const prompt = textOf(promptsOf(source)[1]);
		expect(prompt).toContain("did not move");
		expect(prompt).toContain("stopped your turn");
		expect(prompt).toContain("Run the tests, then open the PR.");
		expect(failure?.message).toBeTruthy();
		expect(JSON.parse(prompt)[0].text).toContain(
			`The reason: ${failure?.message.trim().slice(0, 500).replace(/\.$/, "")}.`,
		);
	});

	test("a stopped chat that cannot move goes on at the source while the other chat moves", async () => {
		const source = await createHost([NEVER_ENDS, ENDS]);
		const stays = await startChat(source);
		const leaves = await startChat(source);
		rmSync(
			claudeSessionPath(
				{ CLAUDE_CONFIG_DIR: claudeDir },
				source.repo.repoPath,
				stays.harnessSessionId,
			),
		);
		await startTurn(source, stays);
		await startTurn(source, leaves);

		const prepared = await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			stopIfBusy: true,
			resumeStopped: true,
		});

		expect(prepared.continuedChatSessionIds).toEqual([leaves.chatSessionId]);
		await waitFor(() => source.harnesses[0]?.prompted.length === 2);
		expect(source.harnesses[1]?.prompted).toHaveLength(1);
	});

	test("the agent goes on at the source, with the reason, when the cloud refuses the workspace", async () => {
		const source = await createHost([NEVER_ENDS, ENDS], {
			api: {
				environment: {
					get: {
						query: async () => ({ repositories: [{ fullName: "acme/web" }] }),
					},
				},
				workspaceMove: {
					begin: { mutate: async () => ({ workspaceMoveId: "move" }) },
					heartbeat: { mutate: async () => ({}) },
					abandon: { mutate: async () => ({}) },
					latest: { query: async () => ({ id: "move", status: "failed" }) },
				},
				cloudWorkspace: {
					create: {
						mutate: async () => {
							throw new Error("The cloud refused the workspace");
						},
					},
				},
			},
		});
		const working = await startChat(source);
		await startTurn(source, working);

		const moved = await source.caller.moveWorkspace({
			workspaceId: source.workspaceId,
			destination: { kind: "cloud", environmentId: ENVIRONMENT_ID },
			resumeStopped: true,
			turnGraceMs: 0,
		});

		expect(moved.resumesStopped).toBe(true);
		await waitFor(() => promptsOf(source).length === 2);
		expect(textOf(promptsOf(source)[1])).toContain(
			"The reason: The cloud refused the workspace.",
		);
	});

	test("one chat moves into a workspace of another project on the same host: nothing is pushed, the other chat goes on, and the agent learns where it is", async () => {
		const source = await createHost([NEVER_ENDS]);
		const moves = await startChat(source);
		const stays = await startChat(source);
		await startTurn(source, moves);
		await startTurn(source, stays);
		const other = await addWorkspace(source);
		const branches = () =>
			execFileSync("git", ["-C", remote, "branch", "--list"], {
				encoding: "utf8",
			});
		const before = branches();

		const prepared = await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			chatSessionIds: [moves.chatSessionId],
			stopIfBusy: true,
			resumeStopped: true,
			turnGraceMs: 0,
		});
		const cursor = prepared.chats[0]?.snapshot;
		if (!cursor) throw new Error("Missing prepared chat revision");
		await bring(source, moves, other.workspaceId, cursor);

		expect(prepared.chats.map((chat) => chat.chatSessionId)).toEqual([
			moves.chatSessionId,
		]);
		expect(branches()).toBe(before);
		expect(statusOf(source, stays.chatSessionId)).toBe("running");
		const scopeOf = (chat: Chat) =>
			source.runtime.commands.getSession({ sessionId: chat.chatSessionId })
				.session?.scopeId;
		expect(scopeOf(moves)).toBe(other.workspaceId);
		expect(scopeOf(stays)).toBe(source.workspaceId);
		expect(
			existsSync(
				claudeSessionPath(
					{ CLAUDE_CONFIG_DIR: claudeDir },
					other.repo.repoPath,
					moves.harnessSessionId,
				),
			),
		).toBe(true);
		await waitFor(() => source.harnesses.length === 3);
		await waitFor(() => source.harnesses[2]?.prompted.length === 1);
		expect(textOf(source.harnesses[2]?.prompted[0])).toContain(
			"did not come with you",
		);

		// The control plane then tells the source to close its copy, which on one host is the chat that moved.
		await expect(
			source.caller.markMoved({
				workspaceId: source.workspaceId,
				chatSessionId: moves.chatSessionId,
				destination: "computer",
			}),
		).rejects.toThrow("not in this workspace");
		expect(source.runtime.live.get(moves.chatSessionId)).not.toBeNull();
	});

	test.each([
		"ready",
		"closed after import",
		"failed",
		"reply lost",
	] as const)("a same-computer chat move without a relay ends %s", async (outcome) => {
		let chat: Chat | undefined;
		let revision: { epoch: string; seq: number } | undefined;
		const other = { workspaceId: "" };
		const moveEnded = Promise.withResolvers<void>();
		const source = await createHost([NEVER_ENDS], {
			api: {
				host: {
					relayEndpoint: {
						query: async () => {
							throw new Error("The relay is not reachable");
						},
					},
				},
				workspaceMove: {
					begin: { mutate: async () => ({ workspaceMoveId: "move" }) },
					heartbeat: { mutate: async () => ({}) },
					abandon: { mutate: async () => ({}) },
					latest: { query: async () => ({ id: "move", status: "failed" }) },
					attach: {
						mutate: async ({
							snapshots,
						}: {
							snapshots: { epoch: string; seq: number }[];
						}) => {
							revision = snapshots[0];
							return {
								skipped: [],
								moves: [
									{ moveId: "chat-move", chatSessionId: chat?.chatSessionId },
								],
							};
						},
					},
				},
				chatMove: {
					claim: {
						mutate: async () => {
							if (!chat || !revision)
								throw new Error("Missing prepared chat revision");
							const bundle = uploaded.get(chat.chatSessionId);
							return {
								workspaceId: other.workspaceId,
								chatSessionId: chat.chatSessionId,
								session: {
									harness: "claude-acp",
									harnessSessionId: chat.harnessSessionId,
									title: null,
									epoch: revision.epoch,
									lastSeq: revision.seq,
								},
								bundle: { url: bundleUrl(chat.chatSessionId), ...bundle },
							};
						},
					},
					events: { query: async () => ({ events: [], nextAfterSeq: null }) },
					complete: {
						mutate: async () => {
							if (outcome === "failed")
								throw new Error("Ownership switch refused");
							if (outcome === "closed after import") {
								await source.runtime.commands.closeSession({ sessionId: id });
							}
							if (outcome === "ready") {
								await source.caller.markMoved({
									workspaceId: source.workspaceId,
									chatSessionId: id,
									destination: "computer",
									toWorkspaceId: other.workspaceId,
								});
							}
							moveEnded.resolve();
							if (outcome === "reply lost")
								throw new Error("Lost completion reply");
							return {};
						},
					},
					fail: {
						mutate: async ({ error }: { error: string }) => {
							if (outcome === "failed" && error === "Ownership switch refused")
								moveEnded.resolve();
							else moveEnded.reject(new Error(error));
							return {};
						},
					},
					latest: {
						query: async () => ({
							id: "chat-move",
							status: outcome === "failed" ? "failed" : "ready",
							toWorkspaceId: other.workspaceId,
						}),
					},
				},
			},
		});
		chat = await startChat(source);
		other.workspaceId = (await addWorkspace(source)).workspaceId;

		const id = chat.chatSessionId;
		if (outcome === "ready") {
			source.runtime.journal.append(id, {
				type: "item",
				turnId: "t1",
				item: toolCall("background"),
			});
		}
		const live = source.runtime.live.get(id);
		const cursor = source.runtime.journal.cursor(id);
		await source.caller.moveChat({
			workspaceId: source.workspaceId,
			chatSessionId: chat.chatSessionId,
			toWorkspaceId: other.workspaceId,
		});
		await moveEnded.promise;
		if (outcome === "failed") {
			expect(source.runtime.sessions.get(id)?.scopeId).toBe(source.workspaceId);
			expect(source.runtime.journal.cursor(id)).toEqual(cursor);
			expect(source.runtime.live.get(id)).toBe(live);
			await source.caller.releaseChats({ chatSessionIds: [id] });
			await expect(
				source.caller.continueChat({ ...chat, workspaceId: other.workspaceId }),
			).rejects.toThrow("not in this workspace");
			return;
		}
		await waitFor(
			() => source.runtime.sessions.get(id)?.scopeId === other.workspaceId,
		);
		expect(source.runtime.journal.cursor(id).epoch).toBe(cursor.epoch);

		expect(
			source.runtime.commands.getSession({ sessionId: chat.chatSessionId })
				.session?.scopeId,
		).toBe(other.workspaceId);
	});

	test("a chat that is not open in the workspace cannot move alone", async () => {
		const source = await createHost([NEVER_ENDS]);
		await startChat(source);

		await expect(
			source.caller.prepareWorkspace({
				workspaceId: source.workspaceId,
				chatSessionIds: [randomUUID()],
				stopIfBusy: true,
			}),
		).rejects.toThrow("not open in this workspace");
		await expect(
			source.caller.moveChat({
				workspaceId: source.workspaceId,
				chatSessionId: randomUUID(),
				toWorkspaceId: randomUUID(),
			}),
		).rejects.toThrow("not in this workspace");
	});

	test("an agent that cannot take the message still starts at the destination", async () => {
		const source = await createHost([NEVER_ENDS]);
		const working = await startChat(source);
		await startTurn(source, working);
		await source.caller.prepareWorkspace({
			workspaceId: source.workspaceId,
			stopIfBusy: true,
			resumeStopped: true,
		});
		const scriptHasNoTurn: Turns = [];
		const destination = await createHost(scriptHasNoTurn);

		await land(destination, working);

		expect(destination.runtime.live.get(working.chatSessionId)).not.toBeNull();
	});
});

test("lease expiry and a simultaneous release start only one replacement terminal", async () => {
	const { db, workspaceId } = await createHost([]);
	const terminalId = randomUUID();
	const now = Date.now();
	db.insert(schema.terminalSessions)
		.values({
			id: terminalId,
			status: "disposed",
			originWorkspaceId: workspaceId,
			createdAt: now,
		})
		.run();
	db.insert(schema.terminalAgentBindings)
		.values({
			terminalId,
			workspaceId,
			agentId: "claude",
			agentSessionId: "session",
			startedAt: now,
			lastEventAt: now,
			lastEventType: "Stop",
			endedAt: now,
			endReason: "disposed",
		})
		.run();
	const ctx = {
		db,
		eventBus: { broadcastTerminalLifecycle: () => {} },
	} as unknown as HostServiceContext;
	const gate = Promise.withResolvers<void>();
	let starts = 0;
	const resume = () =>
		resumeStoppedTerminals(ctx, workspaceId, [terminalId], async () => {
			starts++;
			await gate.promise;
			return { sessionId: "replacement", label: "Claude", kind: "terminal" };
		});
	const both = Promise.all([resume(), resume()]);
	gate.resolve();
	const result = { resumed: ["replacement"], failed: [] };
	expect(await both).toEqual([result, result]);
	expect(starts).toBe(1);
});
