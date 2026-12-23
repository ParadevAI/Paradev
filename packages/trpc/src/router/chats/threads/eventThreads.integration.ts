import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stub } from "../../../../test/stub";

const published: { channel: string; data: Record<string, unknown> }[] = [];
stub(await import("../publish"), {
	publishChats: (channel: string, data: Record<string, unknown>) => {
		published.push({ channel, data });
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
const { THREADS_FLAG } = await import("./flag");
let threadsFlag = true;
stub(posthog, {
	isFeatureEnabled: (flag: string) =>
		Promise.resolve(flag === THREADS_FLAG ? threadsFlag : true),
});
const {
	automationEvents,
	automations,
	automationTriggers,
	chatsMessages,
	chatsThreads,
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
const { dispatchAutomation } = await import("../../automation/dispatch");
const { chatsRouter } = await import("../chats");
const { changingDev } = await import(
	"../devAutomations/ownTriggers/utils/actingDev"
);
const { reportEvent } = await import("../eventMessages");
const { generateBoxKeys } = await import("../turns/box-tokens");
const { claimTurn, endTurnsOn, enqueueTurn, finishTurn, functionTurnInput } =
	await import("../turns/engine");
const { runFunctionStep } = await import("../turns/function-turn");
const { inlineTurnRuns } = await import("../turns/inline-runs");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { memorySessionLogs } = await import("../turns/session-logs");

type TurnDeps = import("../turns/engine").TurnDeps;
type StepScript = NonNullable<Parameters<typeof createStepModel>[0]["script"]>;
type AppendInput = import("@superset/dev-runtime/sessionLog").AppendInput;
type Turn = typeof chatsTurns.$inferSelect;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const suffix = Date.now();
const keys = generateBoxKeys();
const root = mkdtempSync(join(tmpdir(), "event-threads-"));
mkdirSync(join(root, "agent"), { recursive: true });
writeFileSync(join(root, "agent", "AGENTS.md"), "Watch the pull requests.");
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
/** What each model request of a turn was sent as its newest input. */
let prompts: string[] = [];
let logFails: (input: AppendInput) => boolean;
let startedRuns: string[] = [];
let act: StepScript["act"];
/** Awaited before each command in the box, so a test can do something while a step runs. */
let beforeCommand: () => Promise<void>;

/** Runs that only record: each test claims, steps and ends its turns itself. */
const recordedRuns: TurnDeps["turnRuns"] = {
	start: async (turnId) => {
		startedRuns.push(turnId);
		return { outcome: async () => ({ cancelled: true }) };
	},
	idleStop: async () => {},
	settled: async () => {},
	free: async () => {},
	wakeQueued: async () => false,
	watchJob: async () => {},
	runHelper: async () => {},
	agentsEnded: async () => {},
};

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Threads", slug: `event-threads-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `event-threads-${suffix}@example.com`,
		organizationIds: [ORG],
	});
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
});

beforeEach(() => {
	published.length = 0;
	prompts = [];
	startedRuns = [];
	threadsFlag = true;
	logFails = () => false;
	act = undefined;
	beforeCommand = async () => {};
	const logs = memorySessionLogs();
	deps = {
		boxes: memoryBoxes({
			commands: () => ({
				run: async (call) => {
					await beforeCommand();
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
		turnRuns: recordedRuns,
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
						if (logFails(input)) throw new Error("the session log is down");
						return log.append(input);
					},
				};
			},
			model: (definition) =>
				createStepModel({
					tiers: definition.model.tiers,
					gatewayKey: null,
					script: {
						act,
						reply: (prompt) => {
							prompts.push(prompt);
							return `Handled ${prompts.length}`;
						},
					},
				}),
			apiUrl: "http://api.test",
		},
	};
	setChatsTurnRuntime(deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	rmSync(root, { recursive: true, force: true });
});

async function trigger() {
	const { dev, group } = await owner.chats.createDev({
		organizationId: ORG,
		name: `Scout ${crypto.randomUUID().slice(0, 6)}`,
		color: "#F2B23E",
		description: "Reviews pull requests",
	});
	const { id } = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "PR review",
		prompt: "Review the pull request.",
		triggers: [{ config: { kind: "webhook" as const } }],
	});
	const [[automation], [source]] = await Promise.all([
		db.select().from(automations).where(eq(automations.id, id)),
		db
			.select({ id: automationTriggers.id })
			.from(automationTriggers)
			.where(eq(automationTriggers.automationId, id)),
	]);
	if (!automation || !source) throw new Error("no automation");
	return { devId: dev.id, groupId: group.id, automation, triggerId: source.id };
}
type Trigger = Awaited<ReturnType<typeof trigger>>;

async function storedEvent(resourceKey: string | null, title = "Fix it") {
	const [event] = await db
		.insert(automationEvents)
		.values({
			organizationId: ORG,
			provider: "github",
			eventType: "pull_request.synchronize",
			externalEventId: crypto.randomUUID(),
			title,
			resourceKey,
			payload: {},
		})
		.returning({ id: automationEvents.id });
	if (!event) throw new Error("no event");
	return event.id;
}

const send = (from: Trigger, eventId: string) =>
	dispatchAutomation({
		automation: from.automation,
		relayUrl: "",
		trigger: { triggerId: from.triggerId, eventId },
	});

/** An event of the trigger, dispatched: its turn waits in its thread. */
async function eventTurn(from: Trigger, key: string | null): Promise<Turn> {
	const outcome = await send(from, await storedEvent(key));
	const runId = "runId" in outcome ? outcome.runId : null;
	if (!runId) throw new Error("no run");
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.automationRunId, runId));
	if (!turn) throw new Error("no turn");
	return turn;
}

/** Events about one thing that come at once, in the order they came. */
async function eventTurns(from: Trigger, key: string, count: number) {
	const turns = await Promise.all(
		Array.from({ length: count }, () => eventTurn(from, key)),
	);
	const rows = await db
		.select({ turn: chatsTurns })
		.from(chatsTurns)
		.innerJoin(
			chatsMessages,
			eq(chatsMessages.automationRunId, chatsTurns.automationRunId),
		)
		.where(
			inArray(
				chatsTurns.id,
				turns.map((turn) => turn.id),
			),
		)
		.orderBy(asc(chatsMessages.createdAt), asc(chatsTurns.id));
	return rows.map((row) => row.turn);
}

const turnOf = async ({ id }: { id: string }) => {
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, id));
	if (!turn) throw new Error("the turn is gone");
	return turn;
};

const eventOf = async (turn: Turn) => {
	const [message] = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.automationRunId, turn.automationRunId ?? ""));
	if (!message) throw new Error("no event message");
	return message;
};

const threadsIn = (groupId: string) =>
	db
		.select()
		.from(chatsThreads)
		.where(eq(chatsThreads.groupId, groupId))
		.orderBy(asc(chatsThreads.createdAt));

const claimsOf = (turn: Turn) => ({
	turnId: turn.id,
	agentId: turn.agentId,
	groupId: turn.groupId,
	threadId: turn.threadId,
	userId: turn.userId,
});

const eventsIn = (text: string | undefined) =>
	text?.match(/^## Trigger event/gm)?.length ?? 0;

/** A person's message in the thread, and the Dev's turn on it. */
async function personSays(turn: Turn, text: string) {
	const [message] = await db
		.insert(chatsMessages)
		.values({
			groupId: turn.groupId,
			threadId: turn.threadId,
			authorId: OWNER,
			text,
		})
		.returning({ id: chatsMessages.id });
	if (!message) throw new Error("no message");
	await enqueueTurn(deps, {
		agentId: turn.agentId,
		groupId: turn.groupId,
		threadId: turn.threadId,
		messageId: message.id,
	});
	const [made] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.messageId, message.id));
	if (!made) throw new Error("no turn on the message");
	return made;
}

const REPO = "github:42";

test("events about one thing share its thread, also when they come at once; other things get their own", async () => {
	const from = await trigger();
	const [one, two] = await Promise.all([
		eventTurn(from, `${REPO}#7`),
		eventTurn(from, `${REPO}#7`),
	]);
	const other = await eventTurn(from, `${REPO}#8`);

	const threads = await threadsIn(from.groupId);
	expect(threads).toHaveLength(2);
	expect(one.threadId).toBe(two.threadId);
	expect(other.threadId).not.toBe(one.threadId);
	expect((await eventOf(two)).threadId).toBe(one.threadId);
	expect(threads[0]).toMatchObject({
		id: one.threadId,
		agentId: from.devId,
		automationId: from.automation.id,
		resourceKey: `${REPO}#7`,
		title: "Fix it",
	});
	expect([one.automationRunId, two.automationRunId]).toContain(
		threads[0]?.automationRunId ?? "",
	);
	const types = published.map(({ data }) => data.type);
	expect(types.filter((type) => type === "thread.created")).toHaveLength(2);
	expect(types).not.toContain("message.created");
});

test("events with no one thing to be about each get a thread, and a repeated event finds its own", async () => {
	const from = await trigger();
	await eventTurn(from, REPO);
	const eventId = await storedEvent(REPO);
	await send(from, eventId);
	await send(from, eventId);
	const threads = await threadsIn(from.groupId);
	expect(threads.map((thread) => thread.resourceKey)).toEqual([null, null]);
});

test("with the flag off an event is in the main chat, as before threads", async () => {
	threadsFlag = false;
	const from = await trigger();
	const turn = await eventTurn(from, `${REPO}#7`);
	expect(turn.threadId).toBeNull();
	expect((await eventOf(turn)).threadId).toBeNull();
	expect(await threadsIn(from.groupId)).toEqual([]);
	expect(published.map(({ data }) => data.type)).toContain("message.created");
});

test("of ten threads with an event, five run and five wait for one of them to end", async () => {
	const from = await trigger();
	const turns = await Promise.all(
		Array.from({ length: 10 }, (_, i) => eventTurn(from, `${REPO}#${i + 1}`)),
	);
	const claims = await Promise.all(
		turns.map((turn) => claimTurn(deps, turn.id)),
	);
	const kinds = claims.map((claim) => claim.kind);
	expect(kinds.filter((kind) => kind === "run")).toHaveLength(5);
	expect(kinds.filter((kind) => kind === "wait")).toHaveLength(5);

	const running = turns[kinds.indexOf("run")] as Turn;
	const waiting = turns[kinds.indexOf("wait")] as Turn;
	await finishTurn(deps, running.id, { timedOut: false });
	expect((await claimTurn(deps, waiting.id)).kind).toBe("run");
});

test("twelve waiting events are read as ten and two by one turn, oldest first, and all end with it", async () => {
	const from = await trigger();
	const turns = await eventTurns(from, `${REPO}#7`, 12);
	const runs = inlineTurnRuns(() => deps);
	deps.turnRuns = runs;
	// Started newest first: the one that waits longest still goes first.
	for (const turn of [...turns].reverse()) await runs.start(turn.id);
	await runs.idle();

	expect(prompts.map(eventsIn)).toEqual([10, 2]);
	const ids = await Promise.all(
		turns.map(async (turn) => `#${(await eventOf(turn)).id.slice(0, 8)}`),
	);
	const seen = prompts.join("\n");
	const places = ids.map((id) => seen.indexOf(`Event message: ${id}`));
	expect(places).not.toContain(-1);
	expect(places).toEqual([...places].sort((a, b) => a - b));

	const ended = await Promise.all(turns.map(turnOf));
	expect(ended.every((turn) => turn.status === "ended" && !turn.error)).toBe(
		true,
	);
	expect(ended.map((turn) => turn.joinedTurnId)).toEqual([
		null,
		...Array(11).fill(turns[0]?.id),
	]);
	const statuses = await Promise.all(
		turns.map(async (turn) => (await eventOf(turn)).eventStatus),
	);
	expect(new Set(statuses)).toEqual(new Set(["told"]));
});

test("an event that comes as the turn ends starts the next turn", async () => {
	const from = await trigger();
	const first = await eventTurn(from, `${REPO}#7`);
	await claimTurn(deps, first.id);
	expect((await runFunctionStep(deps, first.id, 0, 1)).state).toBe("done");
	const late = await eventTurn(from, `${REPO}#7`);
	expect((await claimTurn(deps, late.id)).kind).toBe("wait");
	await finishTurn(deps, first.id, { timedOut: false, logged: true });

	expect(await turnOf(late)).toMatchObject({
		status: "queued",
		joinedTurnId: null,
	});
	expect((await claimTurn(deps, late.id)).kind).toBe("run");
	await runFunctionStep(deps, late.id, 0, 1);
	expect(prompts.map(eventsIn)).toEqual([1, 1]);
});

test("a taken event's own run stops, and it takes no place from other threads", async () => {
	const from = await trigger();
	const [first, taken] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !taken) throw new Error("no turns");
	await claimTurn(deps, first.id);
	await runFunctionStep(deps, first.id, 0, 1);
	expect(await turnOf(taken)).toMatchObject({
		status: "running",
		joinedTurnId: first.id,
	});
	expect(await claimTurn(deps, taken.id)).toEqual({
		kind: "done",
		outcome: { cancelled: true },
	});
	for (let i = 0; i < 4; i++) {
		const turn = await eventTurn(from, `${REPO}#${i + 20}`);
		expect((await claimTurn(deps, turn.id)).kind).toBe("run");
	}
});

test("a step that crashed before the log had its events gives them again; one that crashed after does not", async () => {
	const from = await trigger();
	const [first, second] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !second) throw new Error("no turns");
	await claimTurn(deps, first.id);
	logFails = (input) => JSON.stringify(input).includes("Trigger event");
	await expect(runFunctionStep(deps, first.id, 0, 1)).rejects.toThrow(
		"the session log is down",
	);
	expect(await turnOf(second)).toMatchObject({
		status: "queued",
		joinedTurnId: first.id,
	});

	logFails = () => false;
	prompts = [];
	const third = await eventTurn(from, `${REPO}#7`);
	await runFunctionStep(deps, first.id, 0, 2);
	expect(prompts.map(eventsIn)).toEqual([3]);
	expect((await turnOf(third)).joinedTurnId).toBe(first.id);

	// As a crash leaves it between the log's write and the event's mark.
	await db
		.update(chatsTurns)
		.set({ status: "queued", startedAt: null })
		.where(eq(chatsTurns.id, second.id));
	await db
		.update(chatsTurns)
		.set({ settledAt: null })
		.where(eq(chatsTurns.id, first.id));
	prompts = [];
	await runFunctionStep(deps, first.id, 0, 3);
	expect(prompts.map(eventsIn)).not.toContain(1);
	expect((await turnOf(second)).status).toBe("running");
});

test("each event of a turn is reported by its message's id and settles on its own", async () => {
	const from = await trigger();
	const [first, second, third] = await eventTurns(from, `${REPO}#7`, 3);
	if (!first || !second || !third) throw new Error("no turns");
	await claimTurn(deps, first.id);
	await runFunctionStep(deps, first.id, 0, 1);
	const claims = claimsOf(first);
	await expect(
		reportEvent(claims, { status: "did", note: "Done" }),
	).rejects.toThrow("Say which event");
	const named = (await eventOf(second)).id.slice(0, 8);
	await reportEvent(claims, {
		status: "did",
		note: "Labelled it",
		event: `#${named}`,
	});
	await finishTurn(deps, first.id, { timedOut: false, error: "it broke" });

	expect(await eventOf(second)).toMatchObject({
		eventStatus: "did",
		eventNote: "Labelled it",
	});
	for (const turn of [first, third])
		expect(await eventOf(turn)).toMatchObject({
			eventStatus: "failed",
			eventNote: "It broke.",
		});
});

test("a person's message goes before waiting events, and one that replaces a turn puts back what that turn had not reported", async () => {
	const from = await trigger();
	const [open, reported] = await eventTurns(from, `${REPO}#7`, 2);
	if (!open || !reported) throw new Error("no turns");
	const asked = await personSays(open, "What is new?");
	expect((await claimTurn(deps, open.id)).kind).toBe("wait");
	expect((await claimTurn(deps, asked.id)).kind).toBe("run");
	await runFunctionStep(deps, asked.id, 0, 1);
	expect(prompts[0]).toContain("What is new?");
	expect(eventsIn(prompts[0])).toBe(2);
	await db
		.update(chatsTurns)
		.set({ settledAt: null })
		.where(eq(chatsTurns.id, asked.id));
	await reportEvent(claimsOf(asked), {
		status: "did",
		note: "Labelled it",
		event: (await eventOf(reported)).id,
	});

	startedRuns = [];
	const next = await personSays(open, "Never mind, only the tests");
	await finishTurn(deps, asked.id, { timedOut: false });
	expect(await turnOf(open)).toMatchObject({
		status: "queued",
		joinedTurnId: null,
	});
	expect(startedRuns).toContain(open.id);
	expect((await eventOf(open)).eventStatus).toBeNull();
	expect((await turnOf(reported)).status).toBe("ended");

	prompts = [];
	await claimTurn(deps, next.id);
	await runFunctionStep(deps, next.id, 0, 1);
	expect(prompts.map(eventsIn)).toEqual([1]);
	expect((await turnOf(open)).joinedTurnId).toBe(next.id);
});

test("for the apps an event waits until a turn takes it, and again once it is put back", async () => {
	const from = await trigger();
	const waiting = await eventTurn(from, `${REPO}#7`);
	const told = () =>
		published
			.map(({ data }) => data.event as Record<string, unknown> | undefined)
			.filter((event) => event?.turnId === waiting.id)
			.map((event) => event?.type);
	const asked = await personSays(waiting, "What is new?");
	await claimTurn(deps, asked.id);
	expect(told()).toEqual(["turn.queued"]);
	await runFunctionStep(deps, asked.id, 0, 1);
	expect(told()).toEqual(["turn.queued", "turn.ended"]);

	await personSays(waiting, "Never mind");
	await finishTurn(deps, asked.id, { timedOut: false });
	expect(told()).toEqual(["turn.queued", "turn.ended", "turn.queued"]);
});

test("a person's turn that took events may not change triggers: their text is in it", async () => {
	const from = await trigger();
	const waiting = await eventTurn(from, `${REPO}#7`);
	const asked = await personSays(waiting, "Pause this trigger");
	await claimTurn(deps, asked.id);
	const claims = { ...claimsOf(asked), userId: OWNER };
	expect(await changingDev(claims)).toMatchObject({ organizationId: ORG });
	await runFunctionStep(deps, asked.id, 0, 1);
	await expect(changingDev(claims)).rejects.toThrow("trigger events");
});

test("the main conversation gets the events of its threads for the time that its messages cover", async () => {
	const from = await trigger();
	const say = async (at: string, threadId: string | null = null) => {
		const [message] = await db
			.insert(chatsMessages)
			.values({
				groupId: from.groupId,
				threadId,
				authorId: OWNER,
				text: at,
				createdAt: new Date(at),
			})
			.returning({ id: chatsMessages.id });
		if (!message) throw new Error("no message");
		return message.id;
	};
	const eventAt = async (at: string, key: string) => {
		const message = await eventOf(await eventTurn(from, key));
		await db
			.update(chatsMessages)
			.set({ createdAt: new Date(at) })
			.where(eq(chatsMessages.id, message.id));
		return message;
	};
	await say("2019-12-31T10:00:00Z");
	const older = await eventAt("2020-01-01T10:00:00Z", `${REPO}#1`);
	await say("2020-01-02T10:00:00Z");
	const between = await eventAt("2020-01-03T10:00:00Z", `${REPO}#2`);
	const newest = await say("2020-01-04T10:00:00Z");
	await say("2020-01-05T10:00:00Z", between.threadId);
	const after = await eventAt("2020-01-06T10:00:00Z", `${REPO}#3`);

	const start = await owner.chats.bootstrap({ organizationId: ORG });
	const ofChat = start.threadEvents?.filter(
		(message) => message.groupId === from.groupId,
	);
	expect(ofChat?.map(({ id }) => id)).toEqual([older.id, between.id, after.id]);
	expect(ofChat?.[1]).toMatchObject({ threadId: between.threadId });

	const page = (limit: number) =>
		owner.chats.olderMessages({
			groupId: from.groupId,
			beforeId: newest,
			limit,
		});
	expect((await page(1)).threadEvents?.map(({ id }) => id)).toEqual([
		between.id,
	]);
	expect((await page(50)).threadEvents?.map(({ id }) => id)).toEqual([
		older.id,
		between.id,
	]);

	threadsFlag = false;
	expect(
		await owner.chats.bootstrap({ organizationId: ORG }),
	).not.toHaveProperty("threadEvents");
});

const newDev = (name: string) =>
	owner.chats.createDev({
		organizationId: ORG,
		name,
		color: "#F2B23E",
		description: "Helps",
	});

/** A task of the Dev, with its turn running in its thread. */
async function runningTask(groupId: string, assignee: string) {
	await owner.chats.createTask({
		groupId,
		task: { title: "Write the report", assignee },
	});
	const task = await turnOf({ id: startedRuns.at(-1) ?? "" });
	const { threadId } = task;
	if (!threadId) throw new Error("the task has no thread");
	expect((await claimTurn(deps, task.id)).kind).toBe("run");
	const say = async (text: string) => {
		startedRuns = [];
		await owner.chats.sendMessage({ groupId, threadId, text });
		return turnOf({ id: startedRuns[0] ?? "" });
	};
	const said = async () =>
		(
			await db
				.select({ text: chatsMessages.text })
				.from(chatsMessages)
				.where(eq(chatsMessages.threadId, threadId))
				.orderBy(asc(chatsMessages.createdAt))
		).map((message) => message.text);
	return { task, say, said };
}

test("a message in a task's thread reaches the task's running turn, which answers it once and goes on; one for another Dev does not", async () => {
	const { group, dev } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Reports",
	});
	const { dev: other } = await newDev("Other");
	await owner.chats.addDevToGroup({ groupId: group.id, devId: other.id });
	const { task, say, said } = await runningTask(group.id, dev.id);

	const read: string[] = [];
	const sent: Turn[] = [];
	let working = false;
	act = (prompt): ReturnType<NonNullable<StepScript["act"]>> => {
		read.push(prompt);
		working = read.length === 1;
		if (working) return { name: "bash", arguments: { command: "true" } };
		return { name: "send_update", arguments: { text: "I add a chart." } };
	};
	beforeCommand = async () => {
		if (!working) return;
		working = false;
		sent.push(await say(`<@dev:${other.id}> check the numbers`));
		sent.push(await say("Add a chart too"));
	};
	expect((await runFunctionStep(deps, task.id, 0, 1)).state).toBe("done");
	await finishTurn(deps, task.id, { timedOut: false, logged: true });

	expect(read).toHaveLength(2);
	expect(read[1]).toContain("Add a chart too");
	expect(read[1]).not.toContain("check the numbers");
	expect(await said()).toEqual([
		`<@dev:${other.id}> check the numbers`,
		"Add a chart too",
		"I add a chart.",
	]);
	const { activity } = await owner.chats.taskActivity({
		taskId: task.taskId ?? "",
	});
	expect(activity.at(-1)?.kind).toBe("done");
	const [forOther, joined] = await Promise.all(sent.map(turnOf));
	expect(joined).toMatchObject({ status: "ended", joinedTurnId: task.id });
	expect(forOther).toMatchObject({ status: "queued", joinedTurnId: null });
	expect(await turnOf(task)).toMatchObject({ superseded: false, error: null });

	const next = await say("Thanks!");
	await claimTurn(deps, next.id);
	const input = await functionTurnInput(deps, next.id);
	if (!input || input === "superseded") throw new Error("nothing to run");
	expect(input.chat?.recent).toContainEqual({
		line: expect.stringContaining("Add a chart too"),
		seen: true,
	});
});

test("a message the task's turn did not read before it ended starts the next turn", async () => {
	const { group, dev } = await newDev("Late");
	const { task, say } = await runningTask(group.id, dev.id);
	expect((await runFunctionStep(deps, task.id, 0, 1)).state).toBe("done");
	const late = await say("And a summary?");
	expect((await claimTurn(deps, late.id)).kind).toBe("wait");
	await finishTurn(deps, task.id, { timedOut: false, logged: true });

	expect(await turnOf(late)).toMatchObject({
		status: "queued",
		joinedTurnId: null,
	});
	expect((await claimTurn(deps, late.id)).kind).toBe("run");
	await runFunctionStep(deps, late.id, 0, 1);
	expect(prompts.at(-1)).toContain("And a summary?");
});

test("a newer message, or the end of one it read, leaves the task's turn at work", async () => {
	const { group, dev } = await newDev("Steady");
	const { task, say } = await runningTask(group.id, dev.id);
	const first = await say("Use the new logo");
	await runFunctionStep(deps, task.id, 0, 1);
	expect(await turnOf(first)).toMatchObject({
		status: "running",
		joinedTurnId: task.id,
	});

	const settled: string[] = [];
	deps.turnRuns = {
		...recordedRuns,
		settled: async (id) => {
			settled.push(id);
		},
	};
	await say("In blue");
	expect((await turnOf(first)).superseded).toBe(false);
	await endTurnsOn(deps, first.messageId ?? "");
	expect((await turnOf(first)).superseded).toBe(true);
	expect(settled).toEqual([]);
	expect((await turnOf(task)).superseded).toBe(false);
});
