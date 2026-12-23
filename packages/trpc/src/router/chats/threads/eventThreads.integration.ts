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
const { eventSteering } = await import("./eventQueue");
const { reportEvent } = await import("../eventMessages");
const { generateBoxKeys } = await import("../turns/box-tokens");
const { claimTurn, enqueueTurn, finishTurn } = await import("../turns/engine");
const { runFunctionStep } = await import("../turns/function-turn");
const { inlineTurnRuns } = await import("../turns/inline-runs");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { memorySessionLogs } = await import("../turns/session-logs");

type TurnDeps = import("../turns/engine").TurnDeps;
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
/** What each model request of a turn was sent as its newest input; a reminder to report is in `reminders`. */
let prompts: string[] = [];
let reminders: string[] = [];
type Act = NonNullable<
	import("@superset/dev-runtime/model/step").StepScript["act"]
>;
/** The tool a turn calls first on an input; it only replies without one. */
let act: Act;
let logFails: (input: AppendInput) => boolean;
let startedRuns: string[] = [];
let freedRuns: string[] = [];

/** Runs that only record: each test claims, steps and ends its turns itself. */
const recordedRuns: TurnDeps["turnRuns"] = {
	start: async (turnId) => {
		startedRuns.push(turnId);
		return { outcome: async () => ({ cancelled: true }) };
	},
	idleStop: async () => {},
	settled: async () => {},
	free: async (turnId) => {
		freedRuns.push(turnId);
	},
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
	reminders = [];
	act = () => undefined;
	startedRuns = [];
	freedRuns = [];
	threadsFlag = true;
	logFails = () => false;
	const logs = memorySessionLogs();
	deps = {
		boxes: memoryBoxes({
			commands: () => ({
				run: (call) =>
					box.commands.run({
						...call,
						env: {
							...call.env,
							[SCRIPT_INPUT_ENV]: inRoot(call.env[SCRIPT_INPUT_ENV] ?? "{}"),
						},
					}),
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
						act: (prompt) => act(prompt),
						reply: (prompt) => {
							if (prompt.includes("have no report")) {
								reminders.push(prompt);
								return "Nothing more";
							}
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
	const onPage = await owner.chats.devAutomations.eventsForChat({
		chatId: from.groupId,
		triggerId: from.automation.id,
	});
	const threadOf = new Map(
		onPage.events.map(({ id, threadId }) => [id, threadId]),
	);
	for (const turn of [one, two, other])
		expect(threadOf.get(turn.automationRunId ?? "")).toBe(turn.threadId);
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

test("of twelve waiting events a turn handles the ten oldest, and the next turn the other two", async () => {
	const from = await trigger();
	const turns = await eventTurns(from, `${REPO}#7`, 12);
	const runs = inlineTurnRuns(() => deps);
	deps.turnRuns = runs;
	// Started newest first: the one that waits longest still goes first.
	for (const turn of [...turns].reverse()) await runs.start(turn.id);
	await runs.idle();

	expect(prompts.map(eventsIn)).toEqual([10, 2]);
	const [events, ended] = await Promise.all([
		Promise.all(turns.map(eventOf)),
		Promise.all(turns.map(turnOf)),
	]);
	const ids = events.map((event) => `#${event.id.slice(0, 8)}`);
	const seen = prompts.join("\n");
	const places = ids.map((id) => seen.indexOf(`Event message: ${id}`));
	expect(places).not.toContain(-1);
	expect(places).toEqual([...places].sort((a, b) => a - b));

	expect(ended.every((turn) => turn.status === "ended" && !turn.error)).toBe(
		true,
	);
	expect(ended.map((turn) => turn.joinedTurnId)).toEqual([
		null,
		...Array(9).fill(turns[0]?.id),
		null,
		turns[10]?.id,
	]);
	const outcomes = events.map(
		({ eventStatus, eventNote }) => `${eventStatus}: ${eventNote}`,
	);
	expect(new Set(outcomes)).toEqual(
		new Set(["skipped: The Dev reported no result."]),
	);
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
	expect(prompts.map(eventsIn)).toEqual([1]);
	expect(await eventOf(first)).toMatchObject({
		eventStatus: "told",
		eventNote: "Handled 1",
	});
});

test("a turn that would end with events it did not report is told once which, and one it reports then is settled so", async () => {
	const from = await trigger();
	const [first, second] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !second) throw new Error("no turns");
	const one = `#${(await eventOf(first)).id.slice(0, 8)}`;
	const two = `#${(await eventOf(second)).id.slice(0, 8)}`;
	act = (prompt) =>
		prompt.includes("have no report")
			? {
					name: "report_event",
					arguments: { status: "did", note: "Labelled it", event: two },
				}
			: undefined;
	await claimTurn(deps, first.id);
	await runFunctionStep(deps, first.id, 0, 1);
	expect(reminders).toHaveLength(1);
	expect(reminders[0]).toContain(`${one}, ${two}`);

	await db
		.update(chatsTurns)
		.set({ settledAt: null })
		.where(eq(chatsTurns.id, first.id));
	await runFunctionStep(deps, first.id, 0, 2);
	expect(reminders).toHaveLength(1);
	await finishTurn(deps, first.id, { timedOut: false });
	expect(await eventOf(second)).toMatchObject({
		eventStatus: "did",
		eventNote: "Labelled it",
	});
	expect((await eventOf(first)).eventStatus).toBe("skipped");
});

test("of a turn's events only the one that a message replies to is told by it", async () => {
	const from = await trigger();
	const [first, second] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !second) throw new Error("no turns");
	const replyTo = `#${(await eventOf(second)).id.slice(0, 8)}`;
	act = (prompt) =>
		eventsIn(prompt) > 0
			? { name: "reply", arguments: { text: "Please approve it", replyTo } }
			: undefined;
	await claimTurn(deps, first.id);
	await runFunctionStep(deps, first.id, 0, 1);
	await finishTurn(deps, first.id, { timedOut: false });
	expect(await eventOf(second)).toMatchObject({
		eventStatus: "told",
		eventNote: "Please approve it",
	});
	expect(await eventOf(first)).toMatchObject({
		eventStatus: "skipped",
		eventNote: "The Dev reported no result.",
	});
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
	const others = await Promise.all(
		Array.from({ length: 4 }, (_, i) => eventTurn(from, `${REPO}#${i + 20}`)),
	);
	const claims = await Promise.all(
		others.map((turn) => claimTurn(deps, turn.id)),
	);
	expect(claims.map((claim) => claim.kind)).toEqual(Array(4).fill("run"));
});

test("a step that crashed before the log had its events gives them again, with one that came since", async () => {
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
});

test("a turn that has its ten events takes no more at its next step", async () => {
	const from = await trigger();
	const [first] = await eventTurns(from, `${REPO}#7`, 10);
	if (!first) throw new Error("no turn");
	await claimTurn(deps, first.id);
	const steering = eventSteering(deps, first, []);
	expect(await steering.unread()).toHaveLength(9);
	await eventTurn(from, `${REPO}#7`);
	expect(await steering.unread()).toEqual([]);
});

test("a step that crashed after the log had its events does not give them again", async () => {
	const from = await trigger();
	const [first, second] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !second) throw new Error("no turns");
	await claimTurn(deps, first.id);
	await runFunctionStep(deps, first.id, 0, 1);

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
	await runFunctionStep(deps, first.id, 0, 2);
	expect(prompts.map(eventsIn)).not.toContain(1);
	expect((await turnOf(second)).status).toBe("running");
});

test("each event of a turn is reported by its message's id and settles on its own", async () => {
	const from = await trigger();
	const [first, second, third] = await eventTurns(from, `${REPO}#7`, 3);
	if (!first || !second || !third) throw new Error("no turns");
	await claimTurn(deps, first.id);
	await db
		.update(chatsTurns)
		.set({ joinedTurnId: first.id, status: "running", startedAt: new Date() })
		.where(inArray(chatsTurns.id, [second.id, third.id]));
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

test("a turn on an event takes no more events while a person's turn waits in the thread", async () => {
	const from = await trigger();
	const running = await eventTurn(from, `${REPO}#7`);
	await claimTurn(deps, running.id);
	const asked = await personSays(running, "What is new?");
	const late = await eventTurn(from, `${REPO}#7`);
	await runFunctionStep(deps, running.id, 0, 1);
	expect(prompts.map(eventsIn)).toEqual([1]);
	expect((await turnOf(late)).joinedTurnId).toBeNull();

	await finishTurn(deps, running.id, { timedOut: false });
	expect((await claimTurn(deps, late.id)).kind).toBe("wait");
	expect((await claimTurn(deps, asked.id)).kind).toBe("run");
});

test.each([
	["message", "is done", {}],
	["message", "fails", { error: "it broke" }],
	["answer", "is done", {}],
	["task_comment", "is done", {}],
] as const)("a person's turn (%s) takes no events, and they start when it %s", async (startedBy, _end, opts) => {
	const from = await trigger();
	const [first, second] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !second) throw new Error("no turns");
	const asked = await personSays(first, "What is new?");
	await db
		.update(chatsTurns)
		.set({ startedBy, prompt: "What is new?" })
		.where(eq(chatsTurns.id, asked.id));
	expect((await claimTurn(deps, asked.id)).kind).toBe("run");
	await runFunctionStep(deps, asked.id, 0, 1);
	expect(prompts.map(eventsIn)).toEqual([0]);
	expect(reminders).toEqual([]);

	freedRuns = [];
	await finishTurn(deps, asked.id, { timedOut: false, ...opts });
	expect(freedRuns).toContain(first.id);
	expect((await claimTurn(deps, first.id)).kind).toBe("run");
	expect((await turnOf(second)).joinedTurnId).toBeNull();
});

test("events wait for both turns when a person's message replaces another, and start after the second", async () => {
	const from = await trigger();
	const waiting = await eventTurn(from, `${REPO}#7`);
	const asked = await personSays(waiting, "What is new?");
	await claimTurn(deps, asked.id);
	const next = await personSays(waiting, "Never mind, only the tests");
	await finishTurn(deps, asked.id, { timedOut: false });
	expect((await claimTurn(deps, waiting.id)).kind).toBe("wait");
	expect((await claimTurn(deps, next.id)).kind).toBe("run");
	await finishTurn(deps, next.id, { timedOut: false });
	expect((await claimTurn(deps, waiting.id)).kind).toBe("run");
});

test("an event its turn never read goes back to the queue, and the apps count it as waiting again", async () => {
	const from = await trigger();
	const [first, second] = await eventTurns(from, `${REPO}#7`, 2);
	if (!first || !second) throw new Error("no turns");
	const told = () =>
		published
			.map(({ data }) => data.event as Record<string, unknown> | undefined)
			.filter((event) => event?.turnId === second.id)
			.map((event) => event?.type);
	expect(told()).toEqual(["turn.queued"]);
	await claimTurn(deps, first.id);
	logFails = (input) => JSON.stringify(input).includes("Trigger event");
	await expect(runFunctionStep(deps, first.id, 0, 1)).rejects.toThrow(
		"the session log is down",
	);
	expect(told()).toEqual(["turn.queued", "turn.ended"]);

	startedRuns = [];
	await finishTurn(deps, first.id, { timedOut: false, error: "it broke" });
	expect(told()).toEqual(["turn.queued", "turn.ended", "turn.queued"]);
	expect(await turnOf(second)).toMatchObject({
		status: "queued",
		joinedTurnId: null,
	});
	expect((await eventOf(second)).eventStatus).toBeNull();
	expect(startedRuns).toContain(second.id);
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
