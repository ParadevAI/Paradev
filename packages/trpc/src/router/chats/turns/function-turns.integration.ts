import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stub } from "../../../../test/stub";

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
let flagOn = true;
const { LOOP_OUTSIDE_FLAG } = await import("./loop-outside");
stub(posthog, {
	isFeatureEnabled: (flag: string) =>
		Promise.resolve(flag === LOOP_OUTSIDE_FLAG ? flagOn : true),
});
const {
	chatsAgents,
	chatsHelpers,
	chatsMessages,
	chatsQuestions,
	chatsSessions,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const {
	AGENT_FILES_SCRIPT,
	JOB_ENV,
	MKDIR_SCRIPT,
	OUTPUT_SCRIPT,
	READDIR_SCRIPT,
	SCRIPT_INPUT_ENV,
	START_SCRIPT,
	STAT_SCRIPT,
	WATCHER_SCRIPT,
} = await import("@superset/dev-runtime/boxClient");
const { localBox } = await import("@superset/dev-runtime/localBox");
const { createStepModel } = await import("@superset/dev-runtime/model/step");
const { HANDOVER_KEY, handoverNoteOf } = await import(
	"@superset/dev-runtime/sessionLog"
);
const { helperResultKey, helperResultOf } = await import(
	"@superset/dev-runtime/subagents"
);
const { and, asc, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { endLostHelpers, HELPER_CLAIM_MS } = await import("./helpers");
const { inlineTurnRuns } = await import("./inline-runs");
const { runFunctionStep } = await import("./function-turn");
const { copiedAgentFiles } = await import("./agent-files");
const { claimTurn, enqueueTurn, finishTurn } = await import("./engine");
const { connectUrl } = await import("../../plugins/proxy/resolve-target");
const { setChatsTurnRuntime } = await import("./runtime");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");
const { openSession } = await import("./sessions");
const { storedOwnerNotes } = await import("./owner-notes");
const { generateBoxKeys, verifyTurnToken } = await import("./box-tokens");
const { TURN_MAX_MS } = await import("./flow");
const { decodeJwt } = await import("jose");
const { DEV_COMMAND_MS } = await import("@superset/dev-runtime/subagentTools");
const keys = generateBoxKeys();

type TurnDeps = import("./engine").TurnDeps;
type TurnRuns = import("./engine").TurnRuns;
type StepScript = import("@superset/dev-runtime/model/step").StepScript;
type RolloverLimits = import("@superset/dev-runtime/rollover").RolloverLimits;
type TurnStart = import("./boxes").TurnStart;
type BoxCommands = import("@superset/dev-runtime/boxClient").BoxCommands;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const suffix = Date.now();

const owner = createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
	createTRPCContext({
		session: {
			user: { id: OWNER, email: `${OWNER}@example.com` },
			session: { activeOrganizationId: ORG },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

let runs: ReturnType<typeof inlineTurnRuns>;
let deps: TurnDeps;
const woken: string[] = [];
const started: TurnStart[] = [];
const execCalls: string[] = [];

const folder = mkdtempSync(join(tmpdir(), "function-turns-"));
const agentFiles = {
	"AGENTS.md": "Track bills and rent.",
	"memory/you.md": "- Mornings.",
	"skills/budget/SKILL.md":
		"---\nname: budget\ndescription: Keeps the budget.\n---\nAdd it up.",
};
for (const [path, content] of Object.entries(agentFiles)) {
	const full = join(folder, "agent", path);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}
const box = localBox({ root: folder });
const SCRIPTS = new Map([
	[AGENT_FILES_SCRIPT, "agentFiles"],
	[STAT_SCRIPT, "stat"],
	[READDIR_SCRIPT, "readdir"],
	[MKDIR_SCRIPT, "mkdir"],
	[START_SCRIPT, "start"],
	[WATCHER_SCRIPT, "watch"],
	[OUTPUT_SCRIPT, "output"],
]);
const BOX_PATH = /(?<=^|["' ])\/(agent|tmp\/dev-agents|home\/dev)(?=[/"']|$)/g;
const inFolder = (text: string) =>
	text.replace(BOX_PATH, (_, top: string) =>
		join(folder, top.replace(/^tmp\//, "")),
	);
const commandEnvs: Record<string, string>[] = [];
/** The call that copies the Dev's files when a turn has ended. */
const COPIES_FILES = "agentFiles ";

/** The Dev's box: a local box at a temp folder for `/agent` and helpers' scratch. It runs file scripts and commands, and records each call. */
const boxCommands: BoxCommands = {
	dirs: box.dirs,
	async run(call) {
		const name = SCRIPTS.get(call.script);
		const raw = call.env[SCRIPT_INPUT_ENV] ?? "{}";
		const input = JSON.parse(raw) as { path?: string; ownerNotes?: boolean };
		execCalls.push(
			`${name ?? "script"} ${input.ownerNotes ? "with memory/you.md" : (input.path ?? "")}`,
		);
		if (!name) throw new Error("not in this test: a script that is not named");
		if (name === "watch")
			commandEnvs.push(JSON.parse(call.env[JOB_ENV] ?? "{}"));
		return box.commands.run({
			...call,
			env: { ...call.env, [SCRIPT_INPUT_ENV]: inFolder(raw) },
		});
	},
	async readFile(path) {
		execCalls.push(`readFile ${path}`);
		return box.commands.readFile(inFolder(path));
	},
	async writeFile(path, bytes) {
		execCalls.push(`writeFile ${path}`);
		return box.commands.writeFile(inFolder(path), bytes);
	},
};

function testDeps(
	budgetMs: number | undefined,
	updates: number,
	options: {
		script?: Partial<StepScript>;
		rollover?: RolloverLimits;
	} = {},
): TurnDeps {
	const boxes = memoryBoxes({ commands: () => boxCommands });
	return {
		boxes: {
			...boxes,
			wake: (agentId, opts) => {
				woken.push(agentId);
				return boxes.wake(agentId, opts);
			},
		},
		runner: {
			start: async (_box, turn) => {
				started.push(turn);
			},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: runs,
		flags: posthog,
		boxKeys: () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
		functionTurns: {
			...memorySessionLogs(),
			model: (definition) =>
				createStepModel({
					tiers: definition.model.tiers,
					gatewayKey: null,
					script: {
						reply: () => "hi from a step",
						updates,
						...options.script,
					},
				}),
			apiUrl: "http://api.test",
			budgetMs,
			...(options.rollover ? { rollover: options.rollover } : {}),
		},
	};
}

async function thread(groupId: string) {
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId))
		.orderBy(asc(chatsMessages.createdAt));
	return rows.map(
		(row) =>
			`${row.authorAgentId ? "dev" : row.authorId ? "person" : "note"}: ${row.text}`,
	);
}

function recordedRuns(started: string[]): TurnRuns {
	return {
		async start(turnId) {
			started.push(turnId);
			return { outcome: async () => ({ cancelled: true }) };
		},
		idleStop: async () => {},
		settled: async () => {},
		free: async () => {},
		watchJob: async () => {},
		runHelper: async () => {},
		agentsEnded: async () => {},
	};
}

async function secondChat(devId: string) {
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Second chat",
	});
	await owner.chats.addDevToGroup({ groupId: group.id, devId });
	return group.id;
}

async function newTurn(
	values: Partial<typeof chatsTurns.$inferInsert> &
		Pick<typeof chatsTurns.$inferInsert, "agentId" | "groupId" | "prompt">,
) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({ runtime: "function", startedBy: "answer", ...values })
		.returning();
	if (!turn) throw new Error("the turn was not stored");
	return turn;
}

const logOf = (sessionId: string) => {
	if (!deps.functionTurns) throw new Error("no session logs");
	return deps.functionTurns.sessionLog(sessionId);
};

/** A turn's steps, as the session log keys them: `<turn>:<step>:<attempt>:<batch>`. */
async function stepsLogged(turn: { id: string; agentId: string }) {
	const sessions = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(
				eq(chatsSessions.agentId, turn.agentId),
				eq(chatsSessions.kind, "chat"),
			),
		);
	const steps = new Set<string>();
	for (const session of sessions)
		for (const row of await logOf(session.id).read()) {
			const [turnId, step] = row.stepKey.split(":");
			if (turnId === turn.id && /^\d+$/.test(step ?? "")) steps.add(step ?? "");
		}
	return steps.size;
}

async function devStatus(devId: string) {
	const [dev] = await db
		.select({ status: chatsAgents.status })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, devId));
	return dev?.status;
}

async function newDev() {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Steps",
		color: "#F2B23E",
		description: "Runs in steps",
	});
	return { groupId: group.id, devId: dev.id };
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Steps Org", slug: `steps-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `steps-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(members).values({
		id: crypto.randomUUID(),
		organizationId: ORG,
		userId: OWNER,
		role: "member",
		createdAt: new Date(),
	});
});

beforeEach(() => {
	woken.length = 0;
	started.length = 0;
	execCalls.length = 0;
	commandEnvs.length = 0;
	runs = inlineTurnRuns(() => deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER]));
	rmSync(folder, { recursive: true, force: true });
});

test("a new Dev's first function turn starts the box, reads the Dev's files, and replies in one step on the chat's open session", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: hello",
		"dev: hi from a step",
	]);
	expect(woken).toEqual([devId]);
	expect(execCalls).toEqual(["agentFiles with memory/you.md", COPIES_FILES]);
	expect(started).toEqual([]);
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId));
	expect(turn).toMatchObject({
		runtime: "function",
		startedBy: "message",
		status: "ended",
		error: null,
		boxId: expect.stringMatching(/^box_/),
	});
	expect(turn && (await stepsLogged(turn))).toBe(1);
	const sessions = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId));
	expect(sessions).toHaveLength(1);
	expect(sessions[0]).toMatchObject({
		groupId,
		kind: "chat",
		previousSessionId: null,
		archivedAt: null,
	});
});

test("a plain reply of a Dev whose files are copied does not start the box or run anything in it", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	const status = spyOn(deps.boxes, "status");
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello" });
	await runs.idle();
	await deps.boxes.stop(devId);
	woken.length = 0;
	execCalls.length = 0;
	status.mockClear();

	await owner.chats.sendMessage({ groupId, text: "hello again" });
	await runs.idle();

	expect((await thread(groupId)).at(-1)).toBe("dev: hi from a step");
	expect({
		wakes: woken.length,
		scripts: execCalls.length,
		status: status.mock.calls.length,
	}).toEqual({ wakes: 0, scripts: 0, status: 1 });
	expect(await devStatus(devId)).toBe("stopped");
});

test("a file the Dev changes in a turn is in the copy its next turn reads", async () => {
	flagOn = true;
	const note = "skills/trips/SKILL.md";
	deps = testDeps(undefined, 0, {
		script: {
			act: (prompt) =>
				prompt.includes("learn trips")
					? {
							name: "bash",
							arguments: {
								command: `mkdir -p ${dirname(note)} && echo "Plan by train." > ${note}`,
							},
						}
					: undefined,
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello" });
	await runs.idle();
	const paths = async () =>
		(await copiedAgentFiles(devId, groupId))?.map((file) => file.path).sort();
	expect(await paths()).toEqual(["AGENTS.md", "skills/budget/SKILL.md"]);

	await owner.chats.sendMessage({ groupId, text: "learn trips" });
	await runs.idle();

	expect(await paths()).toEqual(["AGENTS.md", "skills/budget/SKILL.md", note]);
	rmSync(join(folder, "agent", dirname(note)), { recursive: true });
});

test("a command a function turn runs in the box has the turn's token in its env", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			act: (prompt) =>
				prompt.includes("save my token")
					? {
							name: "bash",
							arguments: { command: 'printf %s "$DEV_TURN_TOKEN" > token.txt' },
						}
					: undefined,
			reply: () => "saved",
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();

	await owner.chats.sendMessage({ groupId, text: "save my token" });
	await runs.idle();

	expect(await thread(groupId)).toEqual([
		"person: save my token",
		"dev: saved",
	]);
	const [turn] = await turnsOf(devId);
	const token = readFileSync(join(folder, "agent", "token.txt"), "utf8");
	expect(await verifyTurnToken(await keys, token)).toMatchObject({
		turnId: turn?.id,
		agentId: devId,
		groupId,
	});
	const { iat = 0, exp = 0 } = decodeJwt(token);
	expect(exp - iat).toBeGreaterThan(5 * 60);
	expect(exp - iat).toBeLessThanOrEqual(TURN_MAX_MS / 1000);
	expect(commandEnvs.length).toBeGreaterThan(0);
	for (const env of commandEnvs) {
		expect(env).toMatchObject({
			DEV_API_URL: "http://api.test",
			DEV_GROUP_ID: groupId,
		});
		expect(
			await verifyTurnToken(await keys, env.DEV_TURN_TOKEN ?? ""),
		).toMatchObject({ turnId: turn?.id });
	}
});

test("a Dev's first function turn imports memory/you.md once, and its tool changes the stored notes", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			act: (prompt) =>
				prompt.includes("evenings")
					? {
							name: "update_owner_notes",
							arguments: { text: "- Evenings." },
						}
					: undefined,
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const youMd = "agentFiles with memory/you.md";
	await owner.chats.sendMessage({ groupId, text: "hello" });
	await runs.idle();
	expect(execCalls).toContain(youMd);
	expect(await storedOwnerNotes(devId)).toBe("- Mornings.");
	execCalls.length = 0;
	await owner.chats.sendMessage({ groupId, text: "I like evenings now" });
	await runs.idle();
	expect(execCalls).not.toContain(youMd);
	expect(await storedOwnerNotes(devId)).toBe("- Evenings.");
	expect(await owner.chats.devMemory({ groupId, devId })).toMatchObject({
		about: "- Evenings.",
	});
});

test("in the owner's 1:1 a function turn's search_chats finds a word said in another chat", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	const { functionTurns } = deps;
	if (!functionTurns) throw new Error("no function turns");
	deps.functionTurns = {
		...functionTurns,
		model: (definition) =>
			createStepModel({
				tiers: definition.model.tiers,
				gatewayKey: null,
				faux: { agentDir: "/agent", devName: "Steps" },
			}),
	};
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const other = await secondChat(devId);
	const word = `quokka${suffix}`;
	await db.insert(chatsMessages).values({
		groupId: other,
		authorId: OWNER,
		text: `the ${word} plan is on`,
	});
	await owner.chats.sendMessage({ groupId, text: `search chats: ${word}` });
	await runs.idle();
	expect((await thread(groupId)).at(-1)).toMatch(
		new RegExp(
			`^dev: Found in past chats: .*Second chat, Owner .*the ${word} plan is on`,
		),
	);
});

test("a reply with replyTo quotes the message its id names", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			act: (prompt) => {
				const [, id] = prompt.match(/Message id: #([0-9a-f]{8})/) ?? [];
				return id
					? { name: "reply", arguments: { text: "quoted", replyTo: `#${id}` } }
					: undefined;
			},
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "which one?" });
	await runs.idle();
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId))
		.orderBy(asc(chatsMessages.createdAt));
	const asked = rows.find((row) => row.text === "which one?");
	const reply = rows.find((row) => row.text === "quoted");
	expect(reply?.replyToId).toBe(asked?.id ?? "missing");
});

test("with a 1 ms budget a turn runs several steps, reads the Dev's files for the first one only, and ends done", async () => {
	flagOn = true;
	deps = testDeps(1, 3);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "work on it" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: work on it",
		"dev: Working (1)",
		"dev: Working (2)",
		"dev: Working (3)",
		"dev: hi from a step",
	]);
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId));
	expect(turn && (await stepsLogged(turn))).toBe(5);
	expect(execCalls).toEqual(["agentFiles with memory/you.md", COPIES_FILES]);
	expect(turn).toMatchObject({ status: "ended", error: null });
});

test("a box turn still wakes the box and goes to the runner", async () => {
	flagOn = false;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello box" });
	for (let tries = 0; tries < 400 && started.length === 0; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	expect(woken).toEqual([devId]);
	expect(started.map((turn) => turn.text.split("\n").at(-1))).toEqual([
		"hello box",
	]);
	const [turn] = await db
		.select({ runtime: chatsTurns.runtime })
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId));
	expect(turn?.runtime).toBe("box");
});

test("function turns of one Dev in two chats run at once, a box turn waits for the Dev, and neither kind replaces the other", async () => {
	flagOn = true;
	const recorded: string[] = [];
	deps = { ...testDeps(undefined, 0), turnRuns: recordedRuns(recorded) };
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const otherChat = await secondChat(devId);
	await newTurn({
		agentId: devId,
		groupId,
		prompt: "first",
		status: "running",
		startedAt: new Date(),
	});
	const there = await newTurn({
		agentId: devId,
		groupId: otherChat,
		prompt: "there",
	});
	const here = await newTurn({ agentId: devId, groupId, prompt: "here" });
	const box = await newTurn({
		agentId: devId,
		groupId: otherChat,
		prompt: "box",
		runtime: "box",
	});
	expect((await claimTurn(deps, box.id)).kind).toBe("wait");
	expect((await claimTurn(deps, there.id)).kind).toBe("run");
	expect((await claimTurn(deps, here.id)).kind).toBe("wait");

	const [message] = await db
		.insert(chatsMessages)
		.values({ groupId: otherChat, authorId: OWNER, text: "new" })
		.returning();
	await enqueueTurn(deps, {
		agentId: devId,
		groupId: otherChat,
		messageId: message?.id ?? "",
	});
	const state = async (turnId: string) =>
		(
			await db
				.select({
					status: chatsTurns.status,
					superseded: chatsTurns.superseded,
				})
				.from(chatsTurns)
				.where(eq(chatsTurns.id, turnId))
		)[0];
	expect(await state(there.id)).toEqual({
		status: "running",
		superseded: false,
	});
	expect(await state(box.id)).toEqual({ status: "queued", superseded: false });
	expect(recorded).toHaveLength(1);
});

test("a turn's end sets the Dev idle only when no other turn of it runs", async () => {
	flagOn = true;
	deps = { ...testDeps(undefined, 0), turnRuns: recordedRuns([]) };
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const otherChat = await secondChat(devId);
	await deps.boxes.wake(devId, {
		boxId: "box_1",
		credential: "",
		env: {},
		files: {},
	});
	const here = await newTurn({
		agentId: devId,
		groupId,
		prompt: "here",
		status: "running",
		startedAt: new Date(),
	});
	const there = await newTurn({
		agentId: devId,
		groupId: otherChat,
		prompt: "there",
		status: "running",
		startedAt: new Date(),
	});
	await db
		.update(chatsAgents)
		.set({ status: "running" })
		.where(eq(chatsAgents.id, devId));
	await finishTurn(deps, there.id, { timedOut: false });
	expect(await devStatus(devId)).toBe("running");
	await finishTurn(deps, here.id, { timedOut: false });
	expect(await devStatus(devId)).toBe("idle");
});

test("a replaced turn's end keeps the Dev working while its newer turn waits", async () => {
	flagOn = true;
	deps = { ...testDeps(undefined, 0), turnRuns: recordedRuns([]) };
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await deps.boxes.wake(devId, {
		boxId: "box_1",
		credential: "",
		env: {},
		files: {},
	});
	const replaced = await newTurn({
		agentId: devId,
		groupId,
		prompt: "first",
		status: "running",
		startedAt: new Date(),
		superseded: true,
		stopReason: "replaced",
	});
	const newer = await newTurn({ agentId: devId, groupId, prompt: "second" });
	await db
		.update(chatsAgents)
		.set({ status: "running" })
		.where(eq(chatsAgents.id, devId));
	await finishTurn(deps, replaced.id, { timedOut: false });
	expect(await devStatus(devId)).toBe("running");
	await db
		.update(chatsTurns)
		.set({ superseded: true, stopReason: "deleted" })
		.where(eq(chatsTurns.id, newer.id));
	expect(await claimTurn(deps, newer.id)).toEqual({
		kind: "done",
		outcome: { cancelled: true },
	});
	expect(await devStatus(devId)).toBe("idle");
});

test("a step of a turn past its time limit does not run, so the claim's stale cut-off never sees it running", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			runtime: "function",
			status: "running",
			prompt: "a long one",
			startedAt: new Date(Date.now() - 31 * 60_000),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	expect(await runFunctionStep(deps, turn.id, 3, 1)).toEqual({
		state: "continue",
		timedOut: true,
	});
	expect(woken).toEqual([]);
});

test("a retried step of a turn that already settled returns its end and does not run again", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			runtime: "function",
			status: "running",
			prompt: "say hi",
			startedAt: new Date(),
			settledAt: new Date(),
			answer: "hi",
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	expect(await runFunctionStep(deps, turn.id, 0, 2)).toEqual({
		state: "done",
	});
	expect(woken).toEqual([]);
	expect(await thread(groupId)).toEqual([]);
});

test("a function turn no step ended writes its end to the session's log", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	const appended: string[] = [];
	const fn = deps.functionTurns;
	if (!fn) throw new Error("no function turns");
	const logOf = fn.sessionLog;
	fn.sessionLog = (sessionId) => {
		const log = logOf(sessionId);
		return {
			...log,
			append: (input) => {
				if (input.turnEnd)
					appended.push(`${input.stepKey} ${input.turnEnd.status}`);
				return log.append(input);
			},
		};
	};
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await openSession(devId, groupId);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			runtime: "function",
			status: "running",
			prompt: "a long one",
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	await finishTurn(deps, turn.id, { timedOut: true });
	expect(appended).toEqual([`${turn.id}:end failed`]);
	const [stepEnded] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			runtime: "function",
			status: "running",
			prompt: "a short one",
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	if (!stepEnded) throw new Error("no turn");
	await finishTurn(deps, stepEnded.id, { timedOut: false, logged: true });
	expect(appended).toHaveLength(1);
});

async function turnsOf(devId: string) {
	return db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId))
		.orderBy(asc(chatsTurns.createdAt));
}

async function questionsIn(groupId: string) {
	return db
		.select()
		.from(chatsQuestions)
		.where(eq(chatsQuestions.groupId, groupId));
}

test("a question ends a function turn as asked, and its answer starts one turn", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			ask: (prompt) =>
				prompt.includes("## New message") ? "Ship today?" : undefined,
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "can we ship" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: can we ship",
		"dev: Ship today?",
	]);
	const [asked] = await questionsIn(groupId);
	if (!asked) throw new Error("the Dev asked nothing");
	expect(asked).toMatchObject({ status: "open", turnWaiting: false });
	const [askedIn] = await turnsOf(devId);
	expect(askedIn).toMatchObject({ status: "ended", error: null });
	expect(askedIn && (await stepsLogged(askedIn))).toBe(1);

	await owner.chats.answerQuestion({ questionId: asked.id, answer: "Yes" });
	await runs.idle();
	expect((await thread(groupId)).at(-1)).toBe("dev: hi from a step");
	const turns = await turnsOf(devId);
	expect(turns).toHaveLength(2);
	expect(turns[1]).toMatchObject({
		runtime: "function",
		status: "ended",
		error: null,
	});
	expect(started).toEqual([]);
});

test("an answer to a step's question that came before the step let go of it still starts a turn", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const [running] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			userId: OWNER,
			prompt: "## New message\ncan we ship",
			status: "running",
			runtime: "function",
		})
		.returning();
	if (!running) throw new Error("the turn was not stored");
	const { stepChatActions } = await import("./chat-actions");
	const { id } = await stepChatActions({
		agentId: devId,
		groupId,
		userId: OWNER,
		turnId: running.id,
	}).questions.ask({
		kind: "select",
		title: "Ship today?",
		options: [{ label: "Yes" }, { label: "No" }],
	});
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, running.id));
	await owner.chats.answerQuestion({ questionId: id, answer: "Yes" });
	await runs.idle();
	expect(await turnsOf(devId)).toHaveLength(2);
});

test("a connect card asks the owner, lets the turn end, and connecting starts one turn", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const [running] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			userId: OWNER,
			prompt: "## New message\nlist my issues",
			status: "running",
			runtime: "function",
		})
		.returning();
	if (!running) throw new Error("the turn was not stored");
	const { stepChatActions, CONNECTED } = await import("./chat-actions");
	const link = connectUrl("linear", ORG);
	await stepChatActions({
		agentId: devId,
		groupId,
		userId: OWNER,
		turnId: running.id,
	}).connect?.({
		plugin: "linear",
		connector: "linear",
		connectorLabel: "Linear",
		connectUrl: link,
		reason: "not_connected",
		accounts: [],
	});
	const [card] = await questionsIn(groupId);
	if (!card) throw new Error("no connect card");
	expect(card).toMatchObject({
		kind: "select",
		title: "Connect Linear so I can go on",
		options: [{ label: CONNECTED }],
		forUserId: OWNER,
		status: "open",
		turnWaiting: false,
	});
	expect(card.body).toContain(link);

	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, running.id));
	await owner.chats.answerQuestion({ questionId: card.id, answer: CONNECTED });
	await runs.idle();
	expect((await thread(groupId)).at(-1)).toBe("dev: hi from a step");
	expect(await turnsOf(devId)).toHaveLength(2);
});

test("a connect card still open is not asked again by a later turn, which hears it is open", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const { stepChatActions } = await import("./chat-actions");
	const states: unknown[] = [];
	for (let turn = 0; turn < 2; turn++) {
		const [running] = await db
			.insert(chatsTurns)
			.values({
				agentId: devId,
				groupId,
				userId: OWNER,
				prompt: "## New message\nlist my issues",
				status: "running",
				runtime: "function",
			})
			.returning();
		if (!running) throw new Error("the turn was not stored");
		states.push(
			await stepChatActions({
				agentId: devId,
				groupId,
				userId: OWNER,
				turnId: running.id,
			}).connect?.({
				plugin: "linear",
				connector: "linear",
				connectorLabel: "Linear",
				connectUrl: null,
				reason: "not_connected",
				accounts: [],
			}),
		);
		await db
			.update(chatsTurns)
			.set({ status: "ended", endedAt: new Date() })
			.where(eq(chatsTurns.id, running.id));
	}
	expect(await questionsIn(groupId)).toHaveLength(1);
	expect(states).toEqual(["posted", "open"]);
});

test("a plugin ready for the owner gets a switch-on card only when the Dev doesn't have it", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const { stepChatActions } = await import("./chat-actions");
	const states: unknown[] = [];
	for (const plugin of ["linear", "notion", "notion"]) {
		const [running] = await db
			.insert(chatsTurns)
			.values({
				agentId: devId,
				groupId,
				userId: OWNER,
				prompt: "## New message\nlist my issues",
				status: "running",
				runtime: "function",
			})
			.returning();
		if (!running) throw new Error("the turn was not stored");
		await db
			.update(chatsAgents)
			.set({ plugins: ["linear"] })
			.where(eq(chatsAgents.id, devId));
		states.push(
			await stepChatActions({
				agentId: devId,
				groupId,
				userId: OWNER,
				turnId: running.id,
			}).switchOn?.({
				plugin,
				label: plugin === "linear" ? "Linear" : "Notion",
			}),
		);
		await db
			.update(chatsTurns)
			.set({ status: "ended", endedAt: new Date() })
			.where(eq(chatsTurns.id, running.id));
	}
	expect(states).toEqual(["on", "posted", "open"]);
	const cards = await questionsIn(groupId);
	expect(cards.map((card) => card.title)).toEqual([
		"Switch on Notion for me so I can go on",
	]);
	expect(cards[0]).toMatchObject({ forUserId: OWNER, turnWaiting: false });
});

test("past the limit the session hands over, and the next turn starts from the note", async () => {
	flagOn = true;
	const note = "Handover: the owner likes green tea.";
	deps = testDeps(undefined, 0, {
		script: {
			reply: (prompt) =>
				prompt.includes(note) ? "You like green tea." : "Noted.",
			handover: note,
		},
		rollover: { tokens: 1, windowShare: 1, compactions: 99 },
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "I like green tea" });
	await runs.idle();
	await owner.chats.sendMessage({ groupId, text: "What do I like?" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: I like green tea",
		"dev: Noted.",
		"person: What do I like?",
		"dev: You like green tea.",
	]);
	const sessions = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId))
		.orderBy(asc(chatsSessions.createdAt));
	expect(
		sessions.map((s) => [s.archivedAt !== null, s.previousSessionId]),
	).toEqual([
		[true, null],
		[true, sessions[0]?.id ?? null],
		[false, sessions[1]?.id ?? null],
	]);
	for (const next of sessions.slice(1)) {
		const rows = await logOf(next.id).read();
		expect(rows[0]?.stepKey).toBe(HANDOVER_KEY);
		expect(handoverNoteOf(rows)).toBe(note);
	}
});

/** Counts how often the whole of a session's log is read. */
function countLogReads(turns: TurnDeps) {
	const { functionTurns } = turns;
	if (!functionTurns) throw new Error("no function turns");
	const counted = { reads: 0 };
	turns.functionTurns = {
		...functionTurns,
		sessionLog: (sessionId) => {
			const log = functionTurns.sessionLog(sessionId);
			return {
				...log,
				read: () => {
					counted.reads++;
					return log.read();
				},
			};
		},
	};
	return counted;
}

test("a step reads its session's log once, also when the session then hands over", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		rollover: { tokens: 1, windowShare: 1, compactions: 99 },
	});
	const log = countLogReads(deps);
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "hello" });
	await runs.idle();
	expect(log.reads).toBe(1);
	const sessions = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId));
	expect(sessions).toHaveLength(2);
});

test("a turn whose session log is gone starts a new session from the chat's recent messages", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			reply: (prompt) =>
				prompt.includes("New session: your earlier conversation") &&
				prompt.includes("- Owner: I like green tea")
					? "You like green tea."
					: "Noted.",
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	await owner.chats.sendMessage({ groupId, text: "I like green tea" });
	await runs.idle();
	const [first] = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId));
	if (!first) throw new Error("no session");
	await deps.functionTurns?.deleteSessionLog(first.id);

	await owner.chats.sendMessage({ groupId, text: "What do I like?" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: I like green tea",
		"dev: Noted.",
		"person: What do I like?",
		"dev: You like green tea.",
	]);
	expect(
		(await turnsOf(devId)).map((turn) => [turn.status, turn.error]),
	).toEqual([
		["ended", null],
		["ended", null],
	]);
	const sessions = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId))
		.orderBy(asc(chatsSessions.createdAt));
	expect(
		sessions.map((s) => [s.archivedAt !== null, s.previousSessionId]),
	).toEqual([
		[true, null],
		[false, first.id],
	]);
});

const resultOf = (prompt: string) =>
	prompt.match(/<result>([\s\S]*?)<\/result>/)?.[1];

const helperScript = (): Partial<StepScript> => ({
	act: (prompt): ReturnType<NonNullable<StepScript["act"]>> => {
		if (!prompt.startsWith("## New message")) return undefined;
		if (prompt.includes("ask scout about bills"))
			return {
				name: "send_message",
				arguments: { to: "scout", message: "And the bills?" },
			};
		if (prompt.includes("research the rent"))
			return {
				name: "agent",
				arguments: {
					description: "the rent",
					prompt: "Find the rent",
					name: "scout",
				},
			};
		return undefined;
	},
	reply: (prompt) => {
		if (prompt === "Task: Find the rent") return "Rent is 1200.";
		if (prompt === "And the bills?") return "Bills are 300.";
		const result = resultOf(prompt);
		return result ? `scout says: ${result}` : "On it.";
	},
});

test("a helper in the background ends with a notice its Dev reads in the chat's session", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, { script: helperScript() });
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();

	await owner.chats.sendMessage({ groupId, text: "research the rent" });
	await runs.idle();
	const helpers = await db
		.select()
		.from(chatsSessions)
		.where(
			and(eq(chatsSessions.agentId, devId), eq(chatsSessions.kind, "helper")),
		);
	expect(helpers).toHaveLength(1);
	expect(helpers[0]).toMatchObject({ groupId });
	expect(await thread(groupId)).toEqual([
		"person: research the rent",
		"dev: On it.",
		"dev: scout says: Rent is 1200.",
	]);
	const [helper] = await db
		.select()
		.from(chatsHelpers)
		.where(eq(chatsHelpers.sessionId, helpers[0]?.id ?? ""));
	expect(helper).toMatchObject({
		name: "scout",
		type: "researcher",
		description: "the rent",
		waitingTurnId: null,
		status: "ended",
		stopReason: "completed",
	});
	const [chat] = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(eq(chatsSessions.agentId, devId), eq(chatsSessions.kind, "chat")),
		);
	expect(helpers[0]?.parentSessionId).toBe(chat?.id ?? "");
	expect(
		helperResultOf(
			await logOf(helper?.sessionId ?? "").readStep(
				helperResultKey(helper?.runId ?? ""),
			),
		),
	).toMatchObject({ answer: "Rent is 1200." });
	expect(
		(await turnsOf(devId)).map((turn) => [turn.status, turn.error]),
	).toEqual([
		["ended", null],
		["ended", null],
	]);
});

test("a helper's dev command has its own token, which names the helper", async () => {
	flagOn = true;
	const script = helperScript();
	deps = testDeps(undefined, 0, {
		script: {
			...script,
			act: (prompt) =>
				prompt === "Task: Find the rent"
					? { name: "dev", arguments: { args: ["chat", "read"] } }
					: script.act?.(prompt),
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();

	await owner.chats.sendMessage({ groupId, text: "research the rent" });
	await runs.idle();

	const [helper] = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(eq(chatsSessions.agentId, devId), eq(chatsSessions.kind, "helper")),
		);
	const tokens = commandEnvs.map((env) => env.DEV_TURN_TOKEN ?? "");
	expect(tokens).toHaveLength(1);
	expect(await verifyTurnToken(await keys, tokens[0] ?? "")).toMatchObject({
		agentId: devId,
		groupId,
		helperId: helper?.id,
	});
	const { iat = 0, exp = 0 } = decodeJwt(tokens[0] ?? "");
	expect(exp - iat).toBe(DEV_COMMAND_MS / 1000);
});

test("a helper's bash runs in the Dev's box in its folder, with a token for the command's limit", async () => {
	flagOn = true;
	const script = helperScript();
	deps = testDeps(undefined, 0, {
		script: {
			...script,
			act: (prompt) =>
				prompt === "Task: Find the rent"
					? {
							name: "bash",
							arguments: {
								command: 'printf %s "$DEV_TURN_TOKEN" > token.txt',
								timeout: 30_000,
							},
						}
					: script.act?.(prompt),
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();

	await owner.chats.sendMessage({ groupId, text: "research the rent" });
	await runs.idle();

	const [helper] = await db
		.select({ id: chatsSessions.id })
		.from(chatsSessions)
		.where(
			and(eq(chatsSessions.agentId, devId), eq(chatsSessions.kind, "helper")),
		);
	const token = readFileSync(
		join(folder, "dev-agents", groupId, "token.txt"),
		"utf8",
	);
	expect(await verifyTurnToken(await keys, token)).toMatchObject({
		agentId: devId,
		groupId,
		helperId: helper?.id,
	});
	const { iat = 0, exp = 0 } = decodeJwt(token);
	expect(exp - iat).toBe(30);
	expect(await thread(groupId)).toEqual([
		"person: research the rent",
		"dev: On it.",
		"dev: scout says: Rent is 1200.",
	]);
});

test("send_message to an ended helper starts its next run, which ends with another notice", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, { script: helperScript() });
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const parent = await openSession(devId, groupId);
	const [helper] = await db
		.insert(chatsSessions)
		.values({
			agentId: devId,
			groupId,
			kind: "helper",
			parentSessionId: parent.id,
		})
		.returning({ id: chatsSessions.id });
	const id = helper?.id ?? "";
	await db.insert(chatsHelpers).values({
		sessionId: id,
		type: "researcher",
		name: "scout",
		description: "the rent",
		status: "ended",
		stopReason: "completed",
		runId: crypto.randomUUID(),
	});

	await owner.chats.sendMessage({ groupId, text: "ask scout about bills" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: ask scout about bills",
		"dev: On it.",
		"dev: scout says: Bills are 300.",
	]);
	const [row] = await db
		.select()
		.from(chatsHelpers)
		.where(eq(chatsHelpers.sessionId, id));
	expect(row).toMatchObject({ status: "ended", stopReason: "completed" });
	expect(
		helperResultOf(await logOf(id).readStep(helperResultKey(row?.runId ?? ""))),
	).toMatchObject({ answer: "Bills are 300." });
	expect(await logOf(id).unread()).toEqual([]);
});

test("an agent kept in the turn: the turn waits for it and its next step gets the result, with no notice", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			act: (prompt) =>
				prompt.startsWith("## New message")
					? {
							name: "agent",
							arguments: {
								description: "the plan",
								prompt: "Plan the week",
								subagent_type: "planner",
								run_in_background: false,
							},
						}
					: undefined,
			reply: (prompt) => {
				if (prompt === "Task: Plan the week") return "1. Pay rent.";
				if (prompt.startsWith("(Agents you kept in this turn"))
					return `Plan: ${prompt.split("\n\n")[1]}`;
				return "unexpected";
			},
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();

	await owner.chats.sendMessage({ groupId, text: "plan my week" });
	await runs.idle();
	expect(await thread(groupId)).toEqual([
		"person: plan my week",
		"dev: Plan: 1. Pay rent.",
	]);
	const turns = await turnsOf(devId);
	expect(turns.map((turn) => turn.status)).toEqual(["ended"]);
	expect(turns[0] && (await stepsLogged(turns[0]))).toBe(2);
	const [helper] = await db
		.select({ row: chatsHelpers })
		.from(chatsHelpers)
		.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
		.where(eq(chatsSessions.agentId, devId));
	expect(helper?.row).toMatchObject({
		status: "ended",
		stopReason: "completed",
		waitingTurnId: turns[0]?.id,
		type: "planner",
	});
});

test("a helper no run took is lost after a short time, and the Dev tells the chat", async () => {
	flagOn = true;
	deps = testDeps(undefined, 0, {
		script: {
			reply: (prompt) =>
				prompt.includes("didn't finish: its run never started")
					? "scout never started."
					: "hi",
		},
	});
	setChatsTurnRuntime(deps);
	const { groupId, devId } = await newDev();
	const [parent] = await db
		.insert(chatsSessions)
		.values({ agentId: devId, groupId, kind: "chat" })
		.returning();
	const [stale, fresh] = [crypto.randomUUID(), crypto.randomUUID()];
	await db.insert(chatsSessions).values(
		[stale, fresh].map((id) => ({
			id,
			agentId: devId,
			groupId,
			kind: "helper" as const,
			parentSessionId: parent?.id,
		})),
	);
	await db.insert(chatsHelpers).values([
		{
			sessionId: stale,
			type: "researcher" as const,
			name: "scout",
			description: "the rent",
			runId: crypto.randomUUID(),
			startedAt: new Date(Date.now() - HELPER_CLAIM_MS - 1_000),
		},
		{
			sessionId: fresh,
			type: "researcher" as const,
			name: "scout",
			description: "the rent",
			runId: crypto.randomUUID(),
		},
	]);

	expect(await endLostHelpers(deps, devId)).toBe(1);
	await runs.idle();
	const helpers = await db
		.select({
			id: chatsHelpers.sessionId,
			stopReason: chatsHelpers.stopReason,
		})
		.from(chatsHelpers)
		.where(inArray(chatsHelpers.sessionId, [stale, fresh]));
	expect(
		Object.fromEntries(helpers.map((helper) => [helper.id, helper.stopReason])),
	).toEqual({ [stale]: "lost", [fresh]: null });
	expect(await thread(groupId)).toEqual(["dev: scout never started."]);
});
