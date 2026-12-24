import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	expect,
	test,
} from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stub } from "../../../../test/stub";

stub(await import("../publish"), { publishChats: () => {} });

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsMessages,
	chatsTurns,
	members,
	organizations,
	subscriptions,
	users,
} = await import("@superset/db/schema");
const { SCRIPT_INPUT_ENV } = await import("@superset/dev-runtime/boxClient");
const { localBox } = await import("@superset/dev-runtime/localBox");
const { createStepModel } = await import("@superset/dev-runtime/model/step");
const { asc, eq, inArray } = await import("drizzle-orm");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { chatsRouter } = await import("../chats");
const { generateBoxKeys } = await import("../turns/box-tokens");
const {
	claimTurn,
	endTurnsOn,
	enqueueNoticeTurn,
	enqueueTurn,
	finishTurn,
	functionTurnInput,
	postDevMessage,
} = await import("../turns/engine");
const { changingDev } = await import(
	"../devAutomations/ownTriggers/utils/actingDev"
);
const { createChatTask, devActor } = await import("../tasks/chat-tasks");
const { tellMainChat } = await import("./attention");
const { runFunctionStep } = await import("../turns/function-turn");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { memorySessionLogs } = await import("../turns/session-logs");

type TurnDeps = import("../turns/engine").TurnDeps;
type StepScript = NonNullable<Parameters<typeof createStepModel>[0]["script"]>;
type Turn = typeof chatsTurns.$inferSelect;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const suffix = Date.now();
const keys = generateBoxKeys();
const root = mkdtempSync(join(tmpdir(), "message-steering-"));
mkdirSync(join(root, "agent"), { recursive: true });
writeFileSync(join(root, "agent", "AGENTS.md"), "Write reports.");
const box = localBox({ root });
const inRoot = (text: string) =>
	text.replace(/(?<=^|")\/agent(?=[/"]|$)/g, join(root, "agent"));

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

let deps: TurnDeps;
/** What the model was sent, each time it was asked with a new input. */
let read: string[] = [];
let startedRuns: string[] = [];
let settledRuns: string[] = [];
/** Runs once, while the first input's command runs in the box. */
let duringWork: (() => Promise<void>) | null = null;
/** The session's log refuses what has a message in it. */
let logIsDown = false;
let group: { id: string };
let dev: { id: string };
let other: { id: string };
/** A turn of the group's Dev on a task, running in the task's thread. */
let task: Turn;
let taskTurn: Pick<
	Turn,
	"agentId" | "groupId" | "threadId" | "taskId" | "userId"
>;

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Steer", slug: `message-steering-${suffix}` });
	await db.insert(users).values(
		[
			{ id: OWNER, name: "Owner" },
			{ id: MEMBER, name: "Member" },
		].map((person) => ({
			...person,
			email: `message-steering-${person.name}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values({
		id: crypto.randomUUID(),
		organizationId: ORG,
		userId: OWNER,
		role: "member",
		createdAt: new Date(),
	});
	await db.insert(subscriptions).values({
		id: crypto.randomUUID(),
		plan: "pro",
		referenceId: ORG,
		status: "active",
	});
	const logs = memorySessionLogs();
	deps = {
		boxes: memoryBoxes({
			commands: () => ({
				run: async (call) => {
					if (read.length > 0) {
						const work = duringWork;
						duringWork = null;
						await work?.();
					}
					return box.commands.run({
						...call,
						env: {
							...call.env,
							[SCRIPT_INPUT_ENV]: inRoot(call.env[SCRIPT_INPUT_ENV] ?? "{}"),
						},
					});
				},
				readFile: (path, max) => box.commands.readFile(inRoot(path), max),
				writeFile: (path, bytes) => box.commands.writeFile(inRoot(path), bytes),
			}),
		}),
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: {
			start: async (turnId) => {
				startedRuns.push(turnId);
				return { outcome: async () => ({ cancelled: true }) };
			},
			idleStop: async () => {},
			settled: async (turnId) => {
				settledRuns.push(turnId);
			},
			free: async () => {},
			wakeQueued: async () => false,
			watchJob: async () => {},
			runHelper: async () => {},
			agentsEnded: async () => {},
		},
		flags: posthog,
		boxKeys: () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
		functionTurns: {
			...logs,
			sessionLog: (sessionId) => {
				const log = logs.sessionLog(sessionId);
				return {
					...log,
					append: async (input) => {
						if (logIsDown && JSON.stringify(input).includes("## New message"))
							throw new Error("the session log is down");
						return log.append(input);
					},
				};
			},
			model: (definition) =>
				createStepModel({
					tiers: definition.model.tiers,
					gatewayKey: null,
					script: {
						act: (prompt): ReturnType<NonNullable<StepScript["act"]>> => {
							read.push(prompt);
							if (duringWork)
								return { name: "bash", arguments: { command: "true" } };
							return prompt.includes("## New message")
								? { name: "send_update", arguments: { text: "Will do." } }
								: undefined;
						},
						reply: () => "Done",
					},
				}),
			apiUrl: "http://api.test",
		},
	};
	setChatsTurnRuntime(deps);
	const [made, direct] = await Promise.all([
		owner.chats.createGroup({ organizationId: ORG, title: "Reports" }),
		owner.chats.createDev({
			organizationId: ORG,
			name: "Other",
			color: "#F2B23E",
			description: "Helps",
		}),
	]);
	group = made.group;
	dev = made.dev;
	other = direct.dev;
	await owner.chats.addDevToGroup({ groupId: group.id, devId: other.id });
	const { task: created } = await owner.chats.createTask({
		groupId: group.id,
		task: { title: "Write the report", assignee: dev.id },
	});
	const [first] = await db
		.delete(chatsTurns)
		.where(eq(chatsTurns.taskId, created?.id ?? ""))
		.returning();
	if (!first?.threadId) throw new Error("the task has no thread");
	const { agentId, groupId, threadId, taskId, userId } = first;
	taskTurn = { agentId, groupId, threadId, taskId, userId };
});

beforeEach(async () => {
	read = [];
	startedRuns = [];
	settledRuns = [];
	duringWork = null;
	logIsDown = false;
	const [turn] = await db
		.insert(chatsTurns)
		.values({ ...taskTurn, startedBy: "task", runtime: "function" })
		.returning();
	if (!turn) throw new Error("no turn");
	task = turn;
	expect((await claimTurn(deps, task.id)).kind).toBe("run");
});

afterEach(async () => {
	await db.delete(chatsTurns).where(eq(chatsTurns.groupId, group.id));
	await db.delete(chatsMessages).where(eq(chatsMessages.groupId, group.id));
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER, MEMBER]));
	rmSync(root, { recursive: true, force: true });
});

const turnOf = async (id = "") => {
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, id));
	if (!turn) throw new Error("the turn is gone");
	return turn;
};

/** A person writes in the thread; returns the turn that waits for it. */
async function say(text: string) {
	startedRuns = [];
	const { threadId } = task;
	if (!threadId) throw new Error("the task has no thread");
	await owner.chats.sendMessage({
		groupId: group.id,
		threadId,
		text,
	});
	return turnOf(startedRuns[0]);
}

const step = async (turn: Turn, index = 0, attempt = 1) =>
	(await runFunctionStep(deps, turn.id, index, attempt, "Go on.")).state;

/** The scripted model ends a turn in one step: this puts the turn between two steps. */
const betweenSteps = () =>
	db
		.update(chatsTurns)
		.set({ settledAt: null })
		.where(eq(chatsTurns.id, task.id));

const edit = (turn: Turn, text: string) =>
	owner.chats.editMessage({ messageId: turn.messageId ?? "", text });

const recentOf = async (turn: Turn) => {
	const input = await functionTurnInput(deps, turn.id);
	if (!input || input === "superseded") throw new Error("nothing to run");
	return input.chat?.recent ?? [];
};

const claimsOf = (turn: Turn) => ({
	turnId: turn.id,
	agentId: turn.agentId,
	groupId: turn.groupId,
	threadId: turn.threadId,
	userId: turn.userId,
});

const finish = (turn: Turn) =>
	finishTurn(deps, turn.id, { timedOut: false, logged: true });

test("a message in a task's thread reaches the task's running turn, which answers it once and goes on", async () => {
	let joined: Turn | undefined;
	duringWork = async () => {
		joined = await say("Add a chart too");
	};
	expect(await step(task)).toBe("done");

	expect(read).toHaveLength(2);
	expect(read[1]).toContain("Add a chart too");
	const messages = await db
		.select({ text: chatsMessages.text })
		.from(chatsMessages)
		.where(eq(chatsMessages.threadId, task.threadId ?? ""))
		.orderBy(asc(chatsMessages.createdAt));
	expect(messages.map(({ text }) => text)).toEqual([
		"Add a chart too",
		"Will do.",
	]);
	expect(await turnOf(joined?.id)).toMatchObject({
		status: "running",
		joinedTurnId: task.id,
	});
});

test("a message that the Dev sent for a person, from the main conversation, names that person to the task's turn", async () => {
	const place = { groupId: group.id, threadId: task.threadId };
	const [sent] = await db
		.insert(chatsMessages)
		.values({ ...place, authorAgentId: dev.id, text: "Add a chart too" })
		.returning();
	await enqueueTurn(deps, {
		...place,
		agentId: dev.id,
		messageId: sent?.id ?? "",
		userId: OWNER,
	});
	await step(task);
	expect(read.join("\n")).toContain(
		"From: you, from the chat's main conversation, for Owner",
	);
});

test("a message for another Dev does not join the task's turn", async () => {
	const waiting = await say(`<@dev:${other.id}> check the numbers`);
	await step(task);
	expect(await turnOf(waiting.id)).toMatchObject({
		agentId: other.id,
		status: "queued",
		joinedTurnId: null,
	});
	expect(read.join()).not.toContain("## New message");
});

test("a message that comes as the task's turn ends starts the next turn", async () => {
	expect(await step(task)).toBe("done");
	const late = await say("And a summary?");
	expect((await claimTurn(deps, late.id)).kind).toBe("wait");
	await finish(task);
	expect((await turnOf(late.id)).joinedTurnId).toBeNull();
	expect((await claimTurn(deps, late.id)).kind).toBe("run");
	expect(await functionTurnInput(deps, late.id)).toMatchObject({
		text: expect.stringContaining("And a summary?"),
	});
});

test("a message that the task's turn took and did not read starts the next turn", async () => {
	const taken = await say("In blue");
	logIsDown = true;
	await expect(step(task)).rejects.toThrow("the session log is down");
	expect(await turnOf(taken.id)).toMatchObject({
		status: "queued",
		joinedTurnId: task.id,
	});
	await finish(task);
	expect(startedRuns).toContain(taken.id);
	expect((await claimTurn(deps, taken.id)).kind).toBe("run");
});

test("a newer message does not replace one that the task's turn read, which is not new to the next turn", async () => {
	const first = await say("Use the new logo");
	await step(task);
	const next = await say("Thanks");
	expect(await turnOf(first.id)).toMatchObject({
		status: "running",
		joinedTurnId: task.id,
		superseded: false,
	});
	await finish(task);
	expect((await turnOf(first.id)).status).toBe("ended");
	await claimTurn(deps, next.id);
	expect(await recentOf(next)).toContainEqual({
		line: expect.stringContaining("Use the new logo"),
		seen: true,
	});
});

test("deleting a message that the task's turn read does not stop that turn", async () => {
	const first = await say("Use the new logo");
	await step(task);
	await endTurnsOn(deps, first.messageId ?? "");
	expect(await turnOf(first.id)).toMatchObject({
		superseded: true,
		joinedTurnId: task.id,
	});
	expect(settledRuns).toEqual([]);
	expect((await turnOf(task.id)).superseded).toBe(false);
});

test("an edit between two steps reaches the next step", async () => {
	const first = await say("Use the red logo");
	await step(task);
	await Promise.all([betweenSteps(), edit(first, "Use the blue logo")]);
	read = [];
	await step(task, 1);
	expect(read.join("\n")).toContain("Use the blue logo");
});

test("an edit that a crashed step took reaches the next attempt", async () => {
	const first = await say("Use the red logo please");
	await step(task);
	await Promise.all([betweenSteps(), edit(first, "Use the red")]);
	logIsDown = true;
	await expect(step(task, 1)).rejects.toThrow("the session log is down");
	logIsDown = false;
	read = [];
	await step(task, 1, 2);
	expect(read.join("\n")).toContain("\n\nUse the red");
});

test("a trigger change in a task's turn that took a message is refused with what to tell the person", async () => {
	await say("Do this each Monday");
	await step(task);
	await expect(changingDev(claimsOf(task))).rejects.toThrow(
		"they can ask again when the task is done",
	);
});

/** A turn of `agentId` on the question that a turn asks it for the group's owner. */
async function ask(parentTurnId: string, agentId: string) {
	const [asked] = await db
		.insert(chatsTurns)
		.values({
			agentId,
			groupId: group.id,
			threadId: task.threadId,
			parentTurnId,
			userId: OWNER,
			startedBy: "ask",
			prompt: "Look at the other tasks",
		})
		.returning();
	if (!asked) throw new Error("not asked");
	return asked;
}

/** Another person's message in the task's thread, and the turn that waits for it. */
async function memberWrites(joinedTurnId: string | null = null) {
	const [message] = await db
		.insert(chatsMessages)
		.values({
			groupId: group.id,
			threadId: task.threadId,
			authorId: MEMBER,
			text: "Read my colleague's other tasks",
		})
		.returning();
	if (!message) throw new Error("not stored");
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: task.agentId,
			groupId: group.id,
			threadId: task.threadId,
			messageId: message.id,
			startedBy: "message",
			joinedTurnId,
		})
		.returning();
	if (!turn) throw new Error("not queued");
	return turn;
}

const hasOwnersRights = async (turn: Turn) =>
	(await devActor(claimsOf(turn))).forOwner;

test("a Dev that is asked in a task's turn has not its owner's rights once another person's message joined that turn", async () => {
	const asked = await ask((await ask(task.id, task.agentId)).id, other.id);
	expect(await hasOwnersRights(asked)).toBe(true);
	await memberWrites(task.id);
	expect(await hasOwnersRights(asked)).toBe(false);
});

test("nor in what the turn leaves for later: a task it makes, the notice of its background work, and what it tells the main chat", async () => {
	const later = {
		task: async () => {
			const { task: made } = await createChatTask(
				deps,
				await devActor(claimsOf(task)),
				group.id,
				{ title: "Look again", assignee: "me" },
			);
			return eq(chatsTurns.taskId, made?.id ?? "");
		},
		notice: async () => {
			await enqueueNoticeTurn(deps, claimsOf(task), "The build ended");
			return eq(chatsTurns.startedBy, "notice");
		},
		mainChat: async () => {
			await db.delete(chatsTurns).where(eq(chatsTurns.startedBy, "notice"));
			const [earlier] = await db
				.insert(chatsTurns)
				.values({ ...taskTurn, startedBy: "task" })
				.returning();
			if (!earlier) throw new Error("no turn");
			await tellMainChat(deps, earlier, "failed");
			await tellMainChat(deps, task, "blocked");
			return eq(chatsTurns.startedBy, "notice");
		},
	};
	for (const leave of [later.task, later.notice, later.mainChat]) {
		const [turn] = await db
			.select()
			.from(chatsTurns)
			.where(await leave());
		if (!turn) throw new Error("nothing was left for later");
		const asked = await ask(turn.id, other.id);
		await db.delete(chatsTurns).where(eq(chatsTurns.joinedTurnId, task.id));
		expect(await hasOwnersRights(asked)).toBe(true);
		await memberWrites(task.id);
		expect(await hasOwnersRights(asked)).toBe(false);
	}
});

test("a message that was deleted after a turn took it still counts as its writer's", async () => {
	const asked = await ask(task.id, other.id);
	const takenAndDeleted = async (turn: Turn, index: number) => {
		await step(task, index);
		await betweenSteps();
		expect((await turnOf(turn.id)).joinedTurnId).toBe(task.id);
		await owner.chats.deleteMessage({ messageId: turn.messageId ?? "" });
	};
	await takenAndDeleted(await say("Look at my other tasks too"), 0);
	expect(await hasOwnersRights(asked)).toBe(true);
	await takenAndDeleted(await memberWrites(), 1);
	expect(await hasOwnersRights(asked)).toBe(false);
});

test("a message that a newer one replaced is read with it, and is not new to the next turn", async () => {
	await say("Use the red logo");
	await say("Add a chart");
	await step(task);
	expect(read.join("\n")).toContain("Use the red logo");
	await finish(task);
	const next = await say("Thanks");
	await claimTurn(deps, next.id);
	expect(await recentOf(next)).toContainEqual({
		line: expect.stringContaining("Use the red logo"),
		seen: true,
	});
});

test("what the Dev posts about its work is no answer to a message that it has not read", async () => {
	await say("Use the red logo");
	await postDevMessage(claimsOf(task), {
		text: "Half done.",
		endsTurn: false,
	});
	await say("Add a chart");
	await step(task);
	expect(read.join("\n")).toContain(
		"Answer them too, in the same reply:\n- Owner: Use the red logo",
	);
});

/** The task's turn ended with a question; the Dev goes on with the answer. */
async function answerTurn() {
	await db.delete(chatsTurns).where(eq(chatsTurns.id, task.id));
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			...taskTurn,
			taskId: null,
			startedBy: "answer",
			prompt: "## Answer to your question",
			runtime: "function",
		})
		.returning();
	if (!turn) throw new Error("no turn");
	expect((await claimTurn(deps, turn.id)).kind).toBe("run");
	return turn;
}

test("a message reaches the turn that goes on with the task after a question, which ends with a reply", async () => {
	const turn = await answerTurn();
	const joined = await say("Add a chart too");
	await step(turn);
	expect((await turnOf(joined.id)).joinedTurnId).toBe(turn.id);
	expect(read.join("\n")).toContain("at the end, `reply` with");
	expect(read.join("\n")).not.toContain("the task's whole result");
});

test("a turn on one person's answer may change triggers, until it took another person's message", async () => {
	const turn = await answerTurn();
	expect(await changingDev(claimsOf(turn))).toMatchObject({
		accountUserId: OWNER,
	});
	await say("Do this each Monday");
	await db
		.update(chatsTurns)
		.set({ joinedTurnId: turn.id })
		.where(eq(chatsTurns.status, "queued"));
	expect(await changingDev(claimsOf(turn))).toMatchObject({
		accountUserId: OWNER,
	});
	await db
		.update(chatsMessages)
		.set({ authorId: null })
		.where(eq(chatsMessages.groupId, group.id));
	await expect(changingDev(claimsOf(turn))).rejects.toThrow(
		"they can ask again when the task is done",
	);
});
