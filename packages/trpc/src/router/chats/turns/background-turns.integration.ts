import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stub } from "../../../../test/stub";

stub(await import("../publish"), { publishChats: () => {} });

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
	chatsGroupMembers,
	chatsJobs,
	chatsMessages,
	chatsQuestions,
	chatsSessions,
	chatsTriggerBatches,
	chatsTriggerEvents,
	chatsTriggers,
	chatsTurns,
	members,
	organizations,
	tasks,
	users,
} = await import("@superset/db/schema");
const { createExecServer, execServerHandler } = await import(
	"@superset/exec-server"
);
const { createStepModel } = await import("@superset/dev-runtime/model/step");
const { and, asc, eq, inArray, isNull } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { inlineTurnRuns } = await import("./inline-runs");
const { setChatsTurnRuntime } = await import("./runtime");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");
const { generateBoxKeys } = await import("./box-tokens");
const { openSession, rollOverSession } = await import("./sessions");
const {
	claimTurn,
	enqueueTurn,
	finishTurn,
	functionTurnInput,
	startRun,
	TURN_WAIT_MS,
	TurnNotStarted,
} = await import("./engine");
const { DAILY_EVENT_CAP, recordEvent, taskTrigger } = await import(
	"./trigger-store"
);
const {
	BATCH_MAX,
	endTriggerTurn,
	enqueueTriggerTurn,
	fireTriggerRetry,
	markBatchHanded,
	queueIfWaiting,
	RETRY_AFTER_MS,
	ReportError,
	reportTriggerEvents,
	takeBatch,
} = await import("./trigger-turns");
const { commentOnChatTask } = await import("../tasks/chat-tasks");
const { findChatTask, setTaskStatus } = await import("../tasks/task-store");
const keys = generateBoxKeys();

type TurnDeps = import("./engine").TurnDeps;
type TurnRuns = import("./engine").TurnRuns;
type StepScript = import("@superset/dev-runtime/model/step").StepScript;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const suffix = Date.now();

const callerFor = (userId: string) =>
	createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);

const folder = mkdtempSync(join(tmpdir(), "background-turns-"));
for (const [path, content] of Object.entries({
	"AGENTS.md": "Track the launch.",
	"memory/you.md": "- Mornings.",
})) {
	const full = join(folder, "agent", path);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}
const execServer = execServerHandler(
	createExecServer({ root: join(folder, "jobs"), cwd: folder }),
	() => true,
);
const FILE_READS = ["fs/readDirectory", "fs/getMetadata", "fs/readFile"];
const execFetch: NonNullable<TurnDeps["execFetch"]> = async (url, init) => {
	const method = url.slice(url.indexOf("exec/v1/") + "exec/v1/".length);
	const params = JSON.parse(String(init.body)) as { path?: string };
	const path = params.path?.replace(/^\/agent(?=\/|$)/, join(folder, "agent"));
	if (!FILE_READS.includes(method) || path === params.path) {
		return Response.json(
			{ error: { code: "FORBIDDEN", message: `not in this test: ${method}` } },
			{ status: 403 },
		);
	}
	return execServer(
		new Request(new URL(url, "http://box.test"), {
			method: "POST",
			headers: init.headers,
			body: JSON.stringify({ ...params, path }),
		}),
	);
};

/** Runs that never run: each start and late retry is only recorded. */
function recordedRuns() {
	const started: string[] = [];
	const retries: { triggerId: string; at: Date }[] = [];
	const runs: TurnRuns = {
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
		async retryTrigger(triggerId, at) {
			retries.push({ triggerId, at });
		},
	};
	return { runs, started, retries };
}

let deps: TurnDeps;

function testDeps(
	turnRuns: TurnRuns,
	options: { script?: Partial<StepScript>; now?: () => Date } = {},
): TurnDeps {
	return {
		boxes: memoryBoxes(),
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns,
		boxKeys: () => keys,
		execFetch,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
		...(options.now ? { now: options.now } : {}),
		functionTurns: {
			...memorySessionLogs(),
			model: (definition) =>
				createStepModel({
					tiers: definition.model.tiers,
					gatewayKey: null,
					script: {
						reply: () => "hi",
						events: () => "Handled the comment.",
						...options.script,
					},
				}),
			apiUrl: "http://api.test",
		},
	};
}

function useInlineRuns(options: Parameters<typeof testDeps>[1] = {}) {
	const runs = inlineTurnRuns(() => deps);
	deps = testDeps(runs, options);
	setChatsTurnRuntime(deps);
	return runs;
}

function useRecordedRuns(options: Parameters<typeof testDeps>[1] = {}) {
	const recorded = recordedRuns();
	deps = testDeps(recorded.runs, options);
	setChatsTurnRuntime(deps);
	return recorded;
}

async function newDev() {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: `Bee ${crypto.randomUUID().slice(0, 4)}`,
		color: "#F2B23E",
		description: "Keeps tasks",
	});
	return { groupId: group.id, devId: dev.id };
}

/** A task of the Dev in its chat. Its own task turn is ended without running: a turn costs seconds here. */
async function newTask(
	groupId: string,
	devId: string,
	description = "",
): Promise<string> {
	useRecordedRuns();
	const { task } = await owner.chats.createTask({
		groupId,
		task: { title: "Ship the report", assignee: devId, description },
	});
	if (!task) throw new Error("the task was not stored");
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.taskId, task.id));
	return task.id;
}

async function eventsOf(devId: string) {
	return db
		.select()
		.from(chatsTriggerEvents)
		.where(eq(chatsTriggerEvents.agentId, devId))
		.orderBy(asc(chatsTriggerEvents.receivedAt), asc(chatsTriggerEvents.id));
}

async function triggerTurnsOf(triggerId: string) {
	return db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.triggerId, triggerId))
		.orderBy(asc(chatsTurns.createdAt));
}

async function newTurn(
	values: Partial<typeof chatsTurns.$inferInsert> &
		Pick<typeof chatsTurns.$inferInsert, "agentId" | "groupId">,
) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({ runtime: "function", ...values })
		.returning();
	if (!turn) throw new Error("the turn was not stored");
	return turn;
}

/** Waiting events of the trigger, one insert for all of them, a millisecond apart. */
async function addEvents(
	trigger: Awaited<ReturnType<typeof taskTrigger>>,
	count: number,
	options: { taskId?: string; from?: Date } = {},
) {
	const from = options.from ?? new Date();
	await db.insert(chatsTriggerEvents).values(
		Array.from({ length: count }, (_, index) => ({
			triggerId: trigger.id,
			agentId: trigger.agentId,
			deliveryId: crypto.randomUUID(),
			taskId: options.taskId ?? null,
			title: `Event ${index + 1}`,
			payload: { n: index + 1 },
			byUserId: OWNER,
			receivedAt: new Date(from.getTime() + index),
		})),
	);
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Bg Org", slug: `bg-org-${suffix}` });
	await db.insert(users).values([
		{
			id: OWNER,
			name: "Ana",
			email: `bg-owner-${suffix}@example.com`,
			organizationIds: [ORG],
		},
		{
			id: MEMBER,
			name: "Bo",
			email: `bg-member-${suffix}@example.com`,
			organizationIds: [ORG],
		},
	]);
	await db.insert(members).values(
		[OWNER, MEMBER].map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member" as const,
			createdAt: new Date(),
		})),
	);
});

beforeEach(() => {
	flagOn = true;
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER, MEMBER]));
	rmSync(folder, { recursive: true, force: true });
});

test("a person's comment on a function Dev's task runs in the Task updates trigger's session to a handled batch", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	const runs = useInlineRuns();
	await owner.chats.commentOnTask({ taskId, text: "Add the totals" });
	await runs.idle();

	const [trigger] = await db
		.select()
		.from(chatsTriggers)
		.where(eq(chatsTriggers.agentId, devId));
	expect(trigger).toMatchObject({
		groupId,
		kind: "task_comments",
		title: "Task updates",
		paused: false,
	});
	if (!trigger) throw new Error("no trigger");
	const [turn] = await triggerTurnsOf(trigger.id);
	expect(turn).toMatchObject({
		status: "ended",
		error: null,
		userId: OWNER,
		answer: "Handled the comment.",
	});
	expect(await eventsOf(devId)).toMatchObject([
		{
			taskId,
			status: "handled",
			action: "acted",
			note: "Done",
			batchId: turn?.id,
			title: 'Ana commented on "Ship the report"',
		},
	]);
	const [batch] = await db
		.select()
		.from(chatsTriggerBatches)
		.where(eq(chatsTriggerBatches.triggerId, trigger.id));
	expect(batch).toMatchObject({
		id: turn?.id,
		count: 1,
		outcome: "Handled the comment.",
	});
	expect(batch?.finishedAt).not.toBeNull();
	const sessions = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.agentId, devId));
	expect(sessions.map((session) => session.triggerId)).toEqual([trigger.id]);
	const posted = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.turnId, turn?.id ?? ""));
	expect(posted).toEqual([]);
	expect(
		(await owner.chats.triggerEvents({ groupId, batchId: turn?.id ?? "" }))
			.events,
	).toMatchObject([{ status: "handled", action: "acted", toolkit: "tasks" }]);
});

test("a Dev's own comment on its task makes no event", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	useRecordedRuns();
	await commentOnChatTask(
		deps,
		{ kind: "dev", agentId: devId, userId: OWNER },
		taskId,
		"Working on it",
	);
	expect(await eventsOf(devId)).toEqual([]);
});

test("a repeat delivery is stored once", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const event = {
		deliveryId: "comment:1",
		taskId: null,
		title: "A comment",
		payload: {},
		byUserId: OWNER,
	};
	expect(await recordEvent(trigger, event, new Date())).not.toBeNull();
	expect(await recordEvent(trigger, event, new Date())).toBeNull();
	expect(await eventsOf(devId)).toHaveLength(1);
});

test("a paused trigger stores a comment as dropped and queues no turn", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	const trigger = await taskTrigger(devId, groupId, new Date());
	await owner.chats.updateTrigger({
		triggerId: trigger.id,
		patch: { paused: true },
	});
	const { started } = useRecordedRuns();
	await owner.chats.commentOnTask({ taskId, text: "Hello?" });
	expect(await eventsOf(devId)).toMatchObject([{ status: "dropped" }]);
	expect(started).toEqual([]);
});

test("past 500 events a Dev a UTC day, an event is stored as capped", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	await db.insert(chatsTriggerEvents).values(
		Array.from({ length: DAILY_EVENT_CAP }, (_, index) => ({
			triggerId: trigger.id,
			agentId: devId,
			deliveryId: `old-${index}`,
			title: "old",
			payload: {},
			status: "handled" as const,
		})),
	);
	const event = await recordEvent(
		trigger,
		{
			deliveryId: "new",
			taskId: null,
			title: "new",
			payload: {},
			byUserId: OWNER,
		},
		new Date(),
	);
	expect(event?.status).toBe("capped");
});

test("a Dev whose turns run in its box still wakes for a comment with a turn of its own, and makes no event", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	flagOn = false;
	const { started } = useRecordedRuns();
	await owner.chats.commentOnTask({ taskId, text: "Box, please" });
	expect(await eventsOf(devId)).toEqual([]);
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, started[0] ?? ""));
	expect(turn?.triggerId).toBeNull();
	expect(turn?.prompt).toStartWith("## Task comment");
});

test("reopening (as marking done) makes an event only when the task's description has a link or the trigger has instructions", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	useRecordedRuns();
	const reopen = async () => {
		const found = await findChatTask(taskId);
		if (!found || !(await setTaskStatus(found, "done", null)))
			throw new Error("the task was not marked done");
		await owner.chats.updateTask({ taskId, patch: { status: "todo" } });
	};
	await reopen();
	expect(await eventsOf(devId)).toEqual([]);
	await db
		.update(chatsTriggers)
		.set({ instructions: "Tell me when a task is reopened." })
		.where(eq(chatsTriggers.agentId, devId));
	await reopen();
	expect(await eventsOf(devId)).toHaveLength(1);
	await db
		.update(chatsTriggers)
		.set({ instructions: "" })
		.where(eq(chatsTriggers.agentId, devId));
	await db
		.update(tasks)
		.set({ description: "See https://example.com/report" })
		.where(eq(tasks.id, taskId));
	await reopen();
	expect(await eventsOf(devId)).toMatchObject([
		{ taskId, title: 'Ana reopened "Ship the report"' },
		{ taskId, title: 'Ana reopened "Ship the report"' },
	]);
});

test("one trigger turn waits at a time: events join it while it waits, and the next is queued while it runs", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const { started } = useRecordedRuns();
	const first = await enqueueTriggerTurn(deps, trigger, OWNER);
	expect(await enqueueTriggerTurn(deps, trigger, OWNER)).toBeNull();
	await db
		.update(chatsTurns)
		.set({ status: "running", startedAt: new Date() })
		.where(eq(chatsTurns.id, first ?? ""));
	const next = await enqueueTriggerTurn(deps, trigger, OWNER);
	expect(next).not.toBeNull();
	expect(started).toEqual([first, next]);
});

test("a function turn waits only for its own session, a box turn for the Dev, and neither kind replaces the other", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	useRecordedRuns();
	await newTurn({
		agentId: devId,
		groupId,
		prompt: "chat",
		status: "running",
		startedAt: new Date(),
	});
	const background = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	const chat = await newTurn({ agentId: devId, groupId, prompt: "chat 2" });
	const box = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		prompt: "box",
		runtime: "box",
	});
	expect((await claimTurn(deps, background.id)).kind).toBe("run");
	expect((await claimTurn(deps, chat.id)).kind).toBe("wait");
	expect((await claimTurn(deps, box.id)).kind).toBe("wait");

	const [message] = await db
		.insert(chatsMessages)
		.values({ groupId, authorId: OWNER, text: "new" })
		.returning();
	await enqueueTurn(deps, {
		agentId: devId,
		groupId,
		messageId: message?.id ?? "",
	});
	const [after] = await db
		.select({ superseded: chatsTurns.superseded })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, background.id));
	expect(after?.superseded).toBe(false);
});

test("the batch step takes the 50 oldest waiting events, and a retried step finds the same batch", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	useRecordedRuns();
	await addEvents(trigger, BATCH_MAX + 1);
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	const taken = await takeBatch(turn);
	expect(taken?.batch).toMatchObject({ id: turn.id, count: BATCH_MAX });
	expect(taken?.more).toBe(true);
	expect(taken?.events.map((event) => event.title)).toEqual(
		Array.from({ length: BATCH_MAX }, (_, index) => `Event ${index + 1}`),
	);
	const again = await takeBatch(turn);
	expect(again?.events.map((event) => event.id)).toEqual(
		taken?.events.map((event) => event.id),
	);
});

test("events about a task whose task turn runs wait for it, and its end queues a trigger turn", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	const trigger = await taskTrigger(devId, groupId, new Date());
	const { started } = useRecordedRuns();
	const taskTurn = await newTurn({
		agentId: devId,
		groupId,
		taskId,
		status: "running",
		startedAt: new Date(),
	});
	await addEvents(trigger, 1, { taskId });
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	expect(await takeBatch(turn)).toBeNull();
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, turn.id));
	await finishTurn(deps, taskTurn.id, { timedOut: false });
	const queued = await triggerTurnsOf(trigger.id);
	expect(queued.at(-1)).toMatchObject({ status: "queued" });
	expect(started).toContain(queued.at(-1)?.id);
});

test("events that never reached a step wait again, with one late retry 10 minutes on that does not retry itself", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	let clock = new Date("2026-12-17T10:00:00Z");
	const { retries } = useRecordedRuns({ now: () => clock });
	await addEvents(trigger, 2);
	const failOnce = async () => {
		const [turn] = (await triggerTurnsOf(trigger.id)).filter(
			(row) => row.status === "queued",
		);
		if (!turn) throw new Error("no queued turn");
		await takeBatch(turn);
		await db
			.update(chatsTurns)
			.set({ status: "ended", error: "its box didn't start" })
			.where(eq(chatsTurns.id, turn.id));
		await endTriggerTurn(deps, turn.id);
		return turn;
	};
	await enqueueTriggerTurn(deps, trigger, OWNER);
	const first = await failOnce();
	expect(
		(await eventsOf(devId)).map((event) => [event.status, event.batchId]),
	).toEqual([
		["pending", null],
		["pending", null],
	]);
	const [batch] = await db
		.select()
		.from(chatsTriggerBatches)
		.where(eq(chatsTriggerBatches.id, first.id));
	expect(batch).toBeUndefined();
	expect(retries).toEqual([
		{
			triggerId: trigger.id,
			at: new Date(clock.getTime() + RETRY_AFTER_MS),
		},
	]);

	clock = new Date(clock.getTime() + RETRY_AFTER_MS);
	await fireTriggerRetry(deps, trigger.id);
	await failOnce();
	expect(retries).toHaveLength(1);
	const [after] = await db
		.select({ retryAt: chatsTriggers.retryAt })
		.from(chatsTriggers)
		.where(eq(chatsTriggers.id, trigger.id));
	expect(after?.retryAt).toBeNull();
});

test("a turn that failed after a step ran hands its events in with the error as the outcome, and report_events then refuses", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const { started } = useRecordedRuns();
	await addEvents(trigger, 2);
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	await takeBatch(turn);
	expect(
		await reportTriggerEvents({ turnId: turn.id, agentId: devId }, [
			{ event: 2, action: "skipped", note: "Nothing to do" },
		]),
	).toBe(1);
	await db
		.update(chatsTurns)
		.set({ status: "ended", steps: 1, error: "it took too long" })
		.where(eq(chatsTurns.id, turn.id));
	await endTriggerTurn(deps, turn.id);
	expect(
		(await eventsOf(devId)).map((event) => [event.status, event.action]),
	).toEqual([
		["handled", null],
		["handled", "skipped"],
	]);
	const [batch] = await db
		.select()
		.from(chatsTriggerBatches)
		.where(eq(chatsTriggerBatches.id, turn.id));
	expect(batch?.outcome).toBe("it took too long");
	expect(started).toEqual([]);
	await expect(
		reportTriggerEvents({ turnId: turn.id, agentId: devId }, [
			{ event: 1, action: "told", note: "late" },
		]),
	).rejects.toBeInstanceOf(ReportError);
});

test("a turn's end sets the Dev idle only when no other turn of it runs", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	useRecordedRuns();
	await deps.boxes.wake(devId, {
		boxId: "box_1",
		credential: "",
		env: {},
		files: {},
	});
	const chat = await newTurn({
		agentId: devId,
		groupId,
		prompt: "chat",
		status: "running",
		startedAt: new Date(),
	});
	const background = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "running",
		startedAt: new Date(),
	});
	await db
		.update(chatsAgents)
		.set({ status: "running" })
		.where(eq(chatsAgents.id, devId));
	const status = async () =>
		(
			await db
				.select({ status: chatsAgents.status })
				.from(chatsAgents)
				.where(eq(chatsAgents.id, devId))
		)[0]?.status;
	await finishTurn(deps, background.id, { timedOut: false });
	expect(await status()).toBe("running");
	await finishTurn(deps, chat.id, { timedOut: false });
	expect(await status()).toBe("idle");
});

test("a chat turn sees a background session's post as new, with a line for the batch it finished", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	useRecordedRuns();
	const t = (minutes: number) => new Date(Date.UTC(2026, 11, 17, 10, minutes));
	await newTurn({
		agentId: devId,
		groupId,
		prompt: "earlier",
		status: "ended",
		startedAt: t(0),
	});
	const background = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "ended",
		startedAt: t(1),
	});
	await db.insert(chatsMessages).values({
		groupId,
		authorAgentId: devId,
		turnId: background.id,
		text: "Posted from the background",
		createdAt: t(2),
	});
	await db.insert(chatsTriggerBatches).values({
		id: background.id,
		groupId,
		triggerId: trigger.id,
		count: 1,
		outcome: "Answered Ana on the task.",
		finishedAt: t(3),
		createdAt: t(1),
	});
	const now = await newTurn({
		agentId: devId,
		groupId,
		prompt: "what did you do?",
		status: "running",
		startedAt: t(4),
	});
	const input = await functionTurnInput(deps, now.id);
	const line = input?.chat.recent.find((entry) =>
		entry.line.includes("Posted from the background"),
	);
	expect(line?.seen).toBe(false);
	expect(input?.chat.background).toEqual([
		"- Task updates: 1 event. Answered Ana on the task.",
	]);
});

test("the chat's triggers, batches and events are read through the API, and only the owner changes a personal Dev's trigger", async () => {
	const { groupId, devId } = await newDev();
	await db
		.insert(chatsGroupMembers)
		.values({ groupId, userId: MEMBER, role: "member" });
	const trigger = await taskTrigger(devId, groupId, new Date());
	useRecordedRuns();
	await addEvents(trigger, 1);
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	await takeBatch(turn);

	expect(
		(await member.chats.groupTriggers({ groupId })).triggers,
	).toMatchObject([{ id: trigger.id, kind: "task_comments", eventsToday: 1 }]);
	expect(
		(await member.chats.triggerBatches({ groupId })).batches,
	).toMatchObject([{ id: turn.id, count: 1, finished: false }]);
	expect(
		(await member.chats.triggerEvents({ groupId, batchId: turn.id })).events,
	).toMatchObject([{ title: "Event 1", status: "pending" }]);
	await expect(
		member.chats.updateTrigger({
			triggerId: trigger.id,
			patch: { paused: true },
		}),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
	const { trigger: changed } = await owner.chats.updateTrigger({
		triggerId: trigger.id,
		patch: { instructions: "Reply on the task." },
	});
	expect(changed).toMatchObject({ instructions: "Reply on the task." });
});

test("when a Dev's owner changes, its trigger's person and the user its trigger turns act for follow the new owner", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	const trigger = await taskTrigger(devId, groupId, new Date());
	await db
		.update(chatsAgents)
		.set({ ownerUserId: MEMBER })
		.where(eq(chatsAgents.id, devId));
	useRecordedRuns();

	expect((await owner.chats.groupTriggers({ groupId })).triggers).toMatchObject(
		[{ id: trigger.id, userId: MEMBER }],
	);
	await owner.chats.commentOnTask({ taskId, text: "Add the totals" });
	const [fromComment] = await triggerTurnsOf(trigger.id);
	expect(fromComment).toMatchObject({ status: "queued", userId: MEMBER });
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.id, fromComment?.id ?? ""));
	const queued = await queueIfWaiting(deps, trigger);
	expect(await triggerTurnsOf(trigger.id)).toMatchObject([
		{ id: fromComment?.id },
		{ id: queued, status: "queued", userId: MEMBER },
	]);
});

test("an answer to a question a background turn asked starts a turn in that trigger's session", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	const runs = useInlineRuns({
		script: {
			ask: (prompt) =>
				prompt.startsWith("## Events") ? "Totals in euros?" : undefined,
		},
	});
	await owner.chats.commentOnTask({ taskId, text: "Add the totals" });
	await runs.idle();
	const [question] = await db
		.select()
		.from(chatsQuestions)
		.where(
			and(eq(chatsQuestions.groupId, groupId), isNull(chatsQuestions.taskId)),
		);
	if (!question) throw new Error("the background turn asked nothing");
	const recorded = useRecordedRuns();
	await owner.chats.answerQuestion({ questionId: question.id, answer: "Yes" });
	const [answerTurn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, recorded.started[0] ?? ""));
	const [trigger] = await db
		.select()
		.from(chatsTriggers)
		.where(eq(chatsTriggers.agentId, devId));
	expect(answerTurn?.triggerId).toBe(trigger?.id ?? "");
	expect(answerTurn?.prompt).toStartWith("## Answer to your question");
});

test("closing a trigger's session for a fresh one ends the helpers it started", async () => {
	const { groupId, devId } = await newDev();
	useRecordedRuns();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const session = await openSession(devId, groupId, trigger.id);
	const [helper] = await db
		.insert(chatsSessions)
		.values({
			agentId: devId,
			groupId,
			parentSessionId: session.id,
			name: "scout",
		})
		.returning({ id: chatsSessions.id });
	const helperId = helper?.id ?? "";
	await db.insert(chatsJobs).values({
		id: helperId,
		agentId: devId,
		groupId,
		kind: "helper",
	});

	await rollOverSession(
		{ ...session, agentId: devId, groupId, triggerId: trigger.id },
		null,
		new Date(),
		deps,
	);

	const [left, [job]] = await Promise.all([
		db
			.select({ id: chatsSessions.id })
			.from(chatsSessions)
			.where(eq(chatsSessions.id, helperId)),
		db
			.select({ status: chatsJobs.status })
			.from(chatsJobs)
			.where(and(eq(chatsJobs.agentId, devId), eq(chatsJobs.id, helperId))),
	]);
	expect(left).toHaveLength(0);
	expect(job?.status).toBe("killed");
});

test("a trigger turn left queued past the turn wait is ended, and the next event queues a new one", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const clock = new Date("2026-12-17T10:00:00Z");
	const { started } = useRecordedRuns({ now: () => clock });
	const lost = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		createdAt: new Date(clock.getTime() - TURN_WAIT_MS - 1),
	});
	const next = await enqueueTriggerTurn(deps, trigger, OWNER);
	expect(next).not.toBeNull();
	expect(started).toEqual([next]);
	const [ended] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, lost.id));
	expect(ended).toMatchObject({ status: "ended", error: "it never started" });
});

test("a comment on a task whose task turn runs queues no trigger turn: the task turn's end does", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	await newTurn({
		agentId: devId,
		groupId,
		taskId,
		status: "running",
		startedAt: new Date(),
	});
	const { started } = useRecordedRuns();
	await owner.chats.commentOnTask({ taskId, text: "Add the totals" });
	const trigger = await taskTrigger(devId, groupId, new Date());
	expect(await eventsOf(devId)).toMatchObject([{ status: "pending" }]);
	expect(await triggerTurnsOf(trigger.id)).toEqual([]);
	expect(started).toEqual([]);
});

test("a turn that failed after a step ran leaves the events beyond its batch a late retry", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const clock = new Date("2026-12-17T10:00:00Z");
	const { retries } = useRecordedRuns({ now: () => clock });
	await addEvents(trigger, BATCH_MAX + 1);
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	await takeBatch(turn);
	await db
		.update(chatsTurns)
		.set({ status: "ended", steps: 2, error: "the step failed" })
		.where(eq(chatsTurns.id, turn.id));
	await endTriggerTurn(deps, turn.id);
	expect(retries).toEqual([
		{ triggerId: trigger.id, at: new Date(clock.getTime() + RETRY_AFTER_MS) },
	]);
});

test("a task turn that ends without running queues a trigger turn for the events it held", async () => {
	const { groupId, devId } = await newDev();
	const taskId = await newTask(groupId, devId);
	const otherTask = await newTask(groupId, devId);
	const trigger = await taskTrigger(devId, groupId, new Date());
	const notStarted = await newTurn({ agentId: devId, groupId, taskId });
	const { runs, started } = recordedRuns();
	deps = testDeps({
		...runs,
		async start(turnId) {
			if (turnId === notStarted.id) throw new Error("no run");
			return runs.start(turnId);
		},
	});
	await addEvents(trigger, 1, { taskId });
	await expect(startRun(deps, notStarted.id)).rejects.toBeInstanceOf(
		TurnNotStarted,
	);
	const [first] = await triggerTurnsOf(trigger.id);
	expect(first).toMatchObject({ status: "queued" });
	expect(started).toEqual([first?.id]);

	const now = new Date();
	await newTurn({
		agentId: devId,
		groupId,
		status: "running",
		startedAt: now,
	});
	const waitedTooLong = await newTurn({
		agentId: devId,
		groupId,
		taskId: otherTask,
		createdAt: new Date(now.getTime() - TURN_WAIT_MS - 1),
	});
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: now })
		.where(eq(chatsTurns.triggerId, trigger.id));
	await addEvents(trigger, 1, { taskId: otherTask });
	expect(await claimTurn(deps, waitedTooLong.id)).toMatchObject({
		kind: "done",
	});
	expect((await triggerTurnsOf(trigger.id)).map((turn) => turn.status)).toEqual(
		["ended", "queued"],
	);
});

test("pausing a trigger drops the events that wait, and a paused trigger's turn takes no batch", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const { started } = useRecordedRuns();
	await addEvents(trigger, 2);
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	await owner.chats.updateTrigger({
		triggerId: trigger.id,
		patch: { paused: true },
	});
	expect((await eventsOf(devId)).map((event) => event.status)).toEqual([
		"dropped",
		"dropped",
	]);
	await db
		.update(chatsTriggerEvents)
		.set({ status: "pending" })
		.where(eq(chatsTriggerEvents.triggerId, trigger.id));
	expect(await takeBatch(turn)).toBeNull();
	await db
		.update(chatsTriggers)
		.set({ retryAt: new Date() })
		.where(eq(chatsTriggers.id, trigger.id));
	await fireTriggerRetry(deps, trigger.id);
	expect(started).toEqual([]);
});

test("a turn that failed after its batch was handed to the model does not hand the batch in again", async () => {
	const { groupId, devId } = await newDev();
	const trigger = await taskTrigger(devId, groupId, new Date());
	const { retries } = useRecordedRuns();
	await addEvents(trigger, 1);
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
	});
	await takeBatch(turn);
	await markBatchHanded(turn.id);
	await db
		.update(chatsTurns)
		.set({ status: "ended", error: "the step failed" })
		.where(eq(chatsTurns.id, turn.id));
	await endTriggerTurn(deps, turn.id);
	expect((await eventsOf(devId)).map((event) => event.status)).toEqual([
		"handled",
	]);
	expect(retries).toEqual([]);
});
