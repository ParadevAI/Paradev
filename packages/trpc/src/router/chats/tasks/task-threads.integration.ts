import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

type Published = { type: string; threadId?: string; event?: Published };
const published: Published[] = [];
stub(await import("../publish"), {
	publishChats: (_channel: string, data: Published) => {
		published.push(data);
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsAgents,
	chatsMessages,
	chatsQuestions,
	chatsTaskNotes,
	chatsTasks,
	chatsThreads,
	chatsTurns,
	members,
	organizations,
	tasks,
	users,
} = await import("@superset/db/schema");
const { and, asc, eq, inArray, isNull } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const {
	beginFunctionTurn,
	claimTurn,
	finishTurn,
	functionTurnInput,
	postDevMessage,
	settleFunctionTurn,
} = await import("../turns/engine");
const { generateBoxKeys } = await import("../turns/box-tokens");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { memorySessionLogs } = await import("../turns/session-logs");
const { openSession } = await import("../turns/sessions");
const { currentThreads, findThread } = await import("../threads/threads");
const { devActor, fireTask, updateChatTask } = await import("./chat-tasks");
const { findChatTask } = await import("./task-store");

type TurnDeps = import("../turns/engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const STRANGER = crypto.randomUUID();
const keys = generateBoxKeys();
const suffix = Date.now();

const callerOf = (userId: string) =>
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
const owner = callerOf(OWNER);

const { LOOP_OUTSIDE_FLAG } = await import("../turns/loop-outside");
let runsOutside = true;
let deps: TurnDeps;
const startedTurns: string[] = [];
const deletedLogs: string[] = [];

beforeAll(async () => {
	await db.insert(organizations).values({
		id: ORG,
		name: "Task Threads Org",
		slug: `task-threads-org-${suffix}`,
	});
	for (const [id, name] of [
		[OWNER, "Ada"],
		[STRANGER, "Sam"],
	] as const) {
		await db.insert(users).values({
			id,
			name,
			email: `task-threads-${name}-${suffix}@example.com`,
			organizationIds: [ORG],
		});
		await db.insert(members).values({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId: id,
			role: "member",
			createdAt: new Date(),
		});
	}
});

/** The group of the tests that hand a task over: its own Dev, and the owner's. */
let shared: { groupId: string; groupsDev: string; ownersDev: string };

beforeAll(async () => {
	const [{ group, dev }, { dev: owned }] = await Promise.all([
		newGroup("Shared"),
		newDev("Second"),
	]);
	await owner.chats.addDevToGroup({ groupId: group.id, devId: owned.id });
	shared = { groupId: group.id, groupsDev: dev.id, ownersDev: owned.id };
});

beforeEach(() => {
	runsOutside = true;
	startedTurns.length = 0;
	deletedLogs.length = 0;
	published.length = 0;
	deps = {
		boxes: memoryBoxes(),
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: {
			start: async (turnId) => {
				startedTurns.push(turnId);
				return { outcome: async () => ({ cancelled: true }) };
			},
			idleStop: async () => {},
			settled: async () => {},
			free: async () => {},
			watchJob: async () => {},
			runHelper: async () => {},
			agentsEnded: async () => {},
		},
		flags: {
			isFeatureEnabled: async (flag: string) =>
				flag === LOOP_OUTSIDE_FLAG ? runsOutside : true,
		},
		functionTurns: {
			...memorySessionLogs(),
			deleteSessionLog: async (id: string) => {
				deletedLogs.push(id);
			},
		} as never,
		boxKeys: () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
	};
	setChatsTurnRuntime(deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER, STRANGER]));
});

const newDev = (name: string) =>
	owner.chats.createDev({
		organizationId: ORG,
		name,
		color: "#F2B23E",
		description: "Helps",
	});

const newGroup = (title: string) =>
	owner.chats.createGroup({ organizationId: ORG, title });

async function newTask(groupId: string, task: Record<string, unknown>) {
	const made = await owner.chats.createTask({
		groupId,
		task: task as { title: string },
	});
	if (!made.task) throw new Error("no task");
	return made.task.id;
}

const threadsAbout = (taskId: string) =>
	db.select().from(chatsThreads).where(eq(chatsThreads.taskId, taskId));

async function threadAbout(taskId: string) {
	const [thread] = await threadsAbout(taskId);
	if (!thread) throw new Error("the task has no thread");
	return thread;
}

async function turnRow(id = startedTurns.at(-1) ?? "") {
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, id));
	if (!turn) throw new Error("no turn");
	return turn;
}

const said = async (threadId: string) =>
	(
		await db
			.select()
			.from(chatsMessages)
			.where(eq(chatsMessages.threadId, threadId))
			.orderBy(asc(chatsMessages.createdAt))
	).map((message) => message.text);

const saidInMain = async (groupId: string) =>
	(
		await db
			.select()
			.from(chatsMessages)
			.where(
				and(eq(chatsMessages.groupId, groupId), isNull(chatsMessages.threadId)),
			)
			.orderBy(asc(chatsMessages.createdAt))
	).map((message) => message.text);

async function personSays(
	place: { groupId: string; id: string },
	text: string,
) {
	startedTurns.length = 0;
	await owner.chats.sendMessage({
		groupId: place.groupId,
		threadId: place.id,
		text,
	});
	return Promise.all(startedTurns.map((id) => turnRow(id)));
}

async function beginTurn() {
	const turn = await turnRow();
	expect(await claimTurn(deps, turn.id)).toMatchObject({ kind: "run" });
	const input = await functionTurnInput(deps, turn.id);
	if (!input || input === "superseded" || input.text === null)
		throw new Error("nothing to run");
	await beginFunctionTurn(turn, input.userId);
	return { turn, text: input.text, recent: input.chat?.recent ?? [] };
}

async function runTurn(answer: string, updates: string[] = []) {
	const { turn, ...input } = await beginTurn();
	for (const text of updates)
		await postDevMessage(
			{ ...turn, turnId: turn.id },
			{ text, endsTurn: false },
		);
	await settleFunctionTurn(deps, turn.id, { answer });
	await finishTurn(deps, turn.id, { timedOut: false });
	return { turn, ...input };
}

test("a task gets one thread, also when it is opened many times at once, and only for the chat's members", async () => {
	const { group } = await newGroup("Race");
	const taskId = await newTask(group.id, { title: "Book it", assignee: "me" });
	expect(await threadsAbout(taskId)).toEqual([]);

	const input = { taskId, groupId: group.id };
	const opened = await Promise.all(
		Array.from({ length: 8 }, () => owner.chats.threads.ofTask(input)),
	);
	expect(new Set(opened.map((thread) => thread.id)).size).toBe(1);
	expect(await threadsAbout(taskId)).toHaveLength(1);
	expect(published.filter((event) => event.type === "thread.created")).toEqual([
		expect.objectContaining({ message: null }),
	]);
	const page = await owner.chats.threads.list({ groupId: group.id, taskId });
	expect(page.threads.map((thread) => thread.id)).toEqual([
		opened[0]?.id ?? "",
	]);
	expect(opened[0]).toMatchObject({ taskId, title: null, devId: null });

	await expect(
		callerOf(STRANGER).chats.threads.ofTask(input),
	).rejects.toMatchObject({
		code: "NOT_FOUND",
	});
	const elsewhere = await newGroup("Elsewhere");
	await expect(
		owner.chats.threads.ofTask({ taskId, groupId: elsewhere.group.id }),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
});

test("a Dev works on its task in the task's thread; the task's note is its last message there, by the same id", async () => {
	const { group, dev } = await newDev("Threader");
	const taskId = await newTask(group.id, { title: "Sum up the notes" });
	const thread = await threadAbout(taskId);
	const { turn, text } = await runTurn("Three themes for @Ada.", [
		"Reading them now.",
	]);
	expect(turn).toMatchObject({
		agentId: dev.id,
		taskId,
		threadId: thread.id,
		startedBy: "task",
		runtime: "function",
	});
	expect(text).toContain("here in the task's thread");

	expect(await said(thread.id)).toEqual([
		"Reading them now.",
		`Three themes for <@user:${OWNER}>.`,
	]);
	expect(await saidInMain(group.id)).toEqual([
		"Added a task: Sum up the notes",
		"Marked it done: Sum up the notes",
	]);

	const { activity } = await owner.chats.taskActivity({ taskId });
	expect(activity.map((entry) => entry.kind)).toEqual([
		"created",
		"assigned",
		"started",
		"progress",
		"done",
	]);
	const note = activity[3];
	expect(note?.text).toBe("Three themes for @Ada.");
	const [message] = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.id, note?.id ?? ""));
	expect(message).toMatchObject({ threadId: thread.id, turnId: turn.id });
});

test("a last message that the Dev already posted as an update is not posted again", async () => {
	const { group } = await newDev("Repeater");
	const taskId = await newTask(group.id, { title: "Check the site" });
	await runTurn("It is up.", ["It is up."]);
	const thread = await threadAbout(taskId);
	expect(await said(thread.id)).toEqual(["It is up."]);
	const { activity } = await owner.chats.taskActivity({ taskId });
	const [message] = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(eq(chatsMessages.threadId, thread.id));
	expect(activity.find((entry) => entry.kind === "progress")?.id).toBe(
		message?.id ?? "",
	);
});

test("a comment from a released app is stored once, on the task, and its turn runs in the thread and fails on the task", async () => {
	const { group, dev } = await newDev("Commented");
	const taskId = await newTask(group.id, { title: "Send the invoice" });
	await runTurn("Sent.");
	const thread = await threadAbout(taskId);
	const before = await said(thread.id);

	const { activity } = await owner.chats.commentOnTask({
		taskId,
		text: "Use the new address",
	});
	expect(activity).toMatchObject({
		kind: "comment",
		text: "Use the new address",
		actor: { kind: "user", id: OWNER },
	});
	const turn = await turnRow();
	expect(turn).toMatchObject({
		agentId: dev.id,
		threadId: thread.id,
		runtime: "function",
		startedBy: "task_comment",
		taskNoteId: activity.id,
	});
	expect(turn.prompt).toContain("Use the new address");
	const queued = published.flatMap(({ event }) =>
		event?.type === "turn.queued" ? [event] : [],
	);
	expect(queued).toEqual([
		expect.objectContaining({ devId: dev.id }),
		expect.objectContaining({ turnId: turn.id }),
	]);

	await claimTurn(deps, turn.id);
	await finishTurn(deps, turn.id, { timedOut: false, error: "it broke" });
	expect(await said(thread.id)).toEqual(before);
	const notes = (await owner.chats.taskActivity({ taskId })).activity;
	expect(notes.slice(-2).map(({ kind, text }) => ({ kind, text }))).toEqual([
		{ kind: "comment", text: "Use the new address" },
		{ kind: "failed", text: "it broke" },
	]);
});

test("with a new assignee the thread stays, the Dev before stops, and the new one starts from the thread", async () => {
	const { groupId, groupsDev: first, ownersDev: second } = shared;
	const taskId = await newTask(groupId, {
		title: "Plan the trip",
		assignee: first,
	});
	const thread = await threadAbout(taskId);
	const { turn: before } = await beginTurn();
	await postDevMessage(
		{ ...before, turnId: before.id },
		{ text: "Trains are booked.", endsTurn: false },
	);
	await owner.chats.updateTask({ taskId, patch: { assignee: second } });
	expect(await turnRow(before.id)).toMatchObject({
		superseded: true,
		stopReason: "cancelled",
	});
	await finishTurn(deps, before.id, { timedOut: false });
	const [next] = await db
		.select()
		.from(chatsTurns)
		.where(and(eq(chatsTurns.taskId, taskId), eq(chatsTurns.agentId, second)));
	expect(next?.threadId).toBe(thread.id);
	startedTurns.push(next?.id ?? "");
	const { text, recent } = await beginTurn();
	expect(text).toContain(`Task: ${taskId} "Plan the trip"`);
	expect(recent).toContainEqual({
		line: expect.stringContaining("Trains are booked."),
		seen: false,
	});
	expect(await threadsAbout(taskId)).toHaveLength(1);
});

test("after a handover the new Dev answers in the thread, without a mention", async () => {
	const { groupId, groupsDev: first, ownersDev: second } = shared;
	const taskId = await newTask(groupId, { title: "Pack", assignee: first });
	await owner.chats.updateTask({ taskId, patch: { assignee: second } });
	const asked = await personSays(await threadAbout(taskId), "Is it done?");
	expect(asked.map((turn) => turn.agentId)).toEqual([second]);
});

for (const [to, assignee] of [
	["a person", "me"],
	["nobody", null],
] as const)
	test(`a Dev whose task goes to ${to} stops, and the task is not done`, async () => {
		const { groupId, groupsDev: devId } = shared;
		const taskId = await newTask(groupId, {
			title: "Write the invite",
			assignee: devId,
		});
		const thread = await threadAbout(taskId);
		const { turn: running } = await beginTurn();
		const [waiting] = await personSays(thread, "Keep it short");
		expect(waiting).toMatchObject({ agentId: devId, status: "queued" });
		const [question] = await db
			.insert(chatsQuestions)
			.values({
				groupId,
				threadId: thread.id,
				agentId: devId,
				kind: "input",
				title: "How short?",
				turnWaiting: false,
				expiresAt: new Date(Date.now() + 60_000),
			})
			.returning();

		await owner.chats.updateTask({ taskId, patch: { assignee } });
		for (const id of [running.id, waiting?.id])
			expect(await turnRow(id)).toMatchObject({
				superseded: true,
				stopReason: "cancelled",
			});
		const [closed] = await db
			.select({ status: chatsQuestions.status })
			.from(chatsQuestions)
			.where(eq(chatsQuestions.id, question?.id ?? ""));
		expect(closed?.status).toBe("cancelled");

		await settleFunctionTurn(deps, running.id, { answer: "Here it is." });
		await finishTurn(deps, running.id, { timedOut: false });
		const { activity } = await owner.chats.taskActivity({ taskId });
		expect(activity.at(-1)?.kind).toBe("assigned");
	});

test("a Dev that gives its task to a person in its turn ends that turn itself: its last message is in the thread, and the task is not done", async () => {
	const { groupId, groupsDev } = shared;
	const taskId = await newTask(groupId, {
		title: "Sign the lease",
		assignee: groupsDev,
	});
	const thread = await threadAbout(taskId);
	const { turn } = await beginTurn();
	const [waiting] = await personSays(thread, "Any news?");

	const actor = await devActor({
		agentId: groupsDev,
		turnId: turn.id,
		userId: OWNER,
	});
	await updateChatTask(deps, actor, taskId, { assignee: OWNER });
	expect((await turnRow(waiting?.id)).superseded).toBe(true);
	await settleFunctionTurn(deps, turn.id, { answer: "Only you can sign it." });
	await finishTurn(deps, turn.id, { timedOut: false });

	expect(await said(thread.id)).toEqual(["Any news?", "Only you can sign it."]);
	expect((await findChatTask(taskId))?.status).toBe("in_progress");
	const { activity } = await owner.chats.taskActivity({ taskId });
	expect(activity.at(-1)).toMatchObject({
		kind: "progress",
		text: "Only you can sign it.",
	});
});

test("a Dev that gets back the task it gave away in a turn that still runs starts again, and that turn does not end the task", async () => {
	const { groupId, groupsDev } = shared;
	const taskId = await newTask(groupId, {
		title: "Sign the lease",
		assignee: groupsDev,
	});
	const { turn } = await beginTurn();
	const actor = await devActor({
		agentId: groupsDev,
		turnId: turn.id,
		userId: OWNER,
	});
	await updateChatTask(deps, actor, taskId, { assignee: OWNER });
	startedTurns.length = 0;

	await owner.chats.updateTask({ taskId, patch: { assignee: groupsDev } });
	expect(startedTurns).toHaveLength(1);
	expect(await turnRow()).toMatchObject({ taskId, agentId: groupsDev });
	await settleFunctionTurn(deps, turn.id, { answer: "Only you can sign it." });
	await finishTurn(deps, turn.id, { timedOut: false });
	expect((await findChatTask(taskId))?.status).toBe("in_progress");
});

test("a Dev that gives its task to the group's Dev in its turn: that one starts, and a failure of that turn leaves the status", async () => {
	const { groupId, ownersDev: first, groupsDev: second } = shared;
	const taskId = await newTask(groupId, {
		title: "Book the hall",
		assignee: first,
	});
	const { turn } = await beginTurn();
	startedTurns.length = 0;

	const actor = await devActor({
		agentId: first,
		turnId: turn.id,
		userId: OWNER,
	});
	await updateChatTask(deps, actor, taskId, { assignee: second });
	expect(startedTurns).toHaveLength(1);
	expect(await turnRow()).toMatchObject({ taskId, agentId: second });

	await settleFunctionTurn(deps, turn.id, { error: "the model failed" });
	await finishTurn(deps, turn.id, { timedOut: false });
	expect((await findChatTask(taskId))?.status).toBe("in_progress");
});

test("a task started early and handed to another Dev before its time starts with that Dev at its time", async () => {
	const { groupId, groupsDev: first, ownersDev: second } = shared;
	const at = new Date(Date.now() + 60 * 60_000);
	const taskId = await newTask(groupId, {
		title: "Send the report",
		assignee: first,
		scheduledAt: at.toISOString(),
	});
	await owner.chats.startTask({ taskId });
	const { turn: early } = await beginTurn();
	startedTurns.length = 0;

	await owner.chats.updateTask({ taskId, patch: { assignee: second } });
	expect(await turnRow(early.id)).toMatchObject({ superseded: true });
	expect(startedTurns).toEqual([]);

	const later = new Date(at.getTime() + 1_000);
	deps.now = () => later;
	await fireTask(deps, taskId, 1, later);
	const started = await Promise.all(startedTurns.map((id) => turnRow(id)));
	expect(started.filter((turn) => turn.taskId === taskId)).toMatchObject([
		{ agentId: second },
	]);
	const cards = (await saidInMain(groupId)).filter((text) =>
		text.includes("Send the report"),
	);
	expect(cards).toEqual(["Added a task: Send the report"]);
});

test("in a group the thread of a person's task needs a mention, and the task's Dev answers without", async () => {
	const { group, dev } = await newGroup("Answers");
	const mine = await newTask(group.id, { title: "Call mum", assignee: "me" });
	const thread = await owner.chats.threads.ofTask({
		taskId: mine,
		groupId: group.id,
	});
	expect(await personSays(thread, "Tomorrow then")).toEqual([]);
	const [mentioned] = await personSays(thread, `<@dev:${dev.id}> the number?`);
	expect(mentioned).toMatchObject({ agentId: dev.id, threadId: thread.id });
	await claimTurn(deps, mentioned?.id ?? "");
	expect(await functionTurnInput(deps, mentioned?.id ?? "")).toMatchObject({
		text: expect.stringContaining(`about the task ${mine}`),
	});

	const its = await newTask(group.id, { title: "Tidy", assignee: dev.id });
	const [answers] = await personSays(await threadAbout(its), "How far?");
	expect(answers?.agentId).toBe(dev.id);
});

test("in a 1:1 its Dev always answers in the thread of a person's task", async () => {
	const direct = await newDev("Direct");
	const own = await newTask(direct.group.id, { title: "Run", assignee: "me" });
	const ownThread = await owner.chats.threads.ofTask({
		taskId: own,
		groupId: direct.group.id,
	});
	expect(await personSays(ownThread, "Any idea?")).toMatchObject([
		{ agentId: direct.dev.id },
	]);
});

test("a Dev's reminder is posted in the main chat, and its work on it runs in the thread", async () => {
	const { group } = await newDev("Clock");
	const at = new Date(Date.now() + 60 * 60_000);
	const taskId = await newTask(group.id, {
		title: "Water the plants",
		scheduledAt: at.toISOString(),
		remind: true,
	});
	const thread = await threadAbout(taskId);
	expect(startedTurns).toEqual([]);
	const later = new Date(at.getTime() + 1_000);
	deps.now = () => later;
	await fireTask(deps, taskId, 0, later);
	expect(await turnRow()).toMatchObject({ taskId, threadId: thread.id });
	expect(await saidInMain(group.id)).toEqual([
		"Added a task: Water the plants",
		`Reminder: Water the plants <@user:${OWNER}>`,
	]);
});

const reminders = async (title: string) =>
	(await saidInMain(shared.groupId)).filter((text) =>
		text.startsWith(`Reminder: ${title}`),
	).length;

/** A reminder for the group's Dev whose time has just come. */
async function dueReminder(title: string) {
	const at = new Date(Date.now() + 60 * 60_000);
	const taskId = await newTask(shared.groupId, {
		title,
		assignee: shared.groupsDev,
		scheduledAt: at.toISOString(),
		remind: true,
	});
	const later = new Date(at.getTime() + 1_000);
	deps.now = () => later;
	await fireTask(deps, taskId, 0, later);
	expect(await reminders(title)).toBe(1);
	return { taskId, at };
}

test("a reminder is not posted again when the task starts again", async () => {
	const { taskId } = await dueReminder("Water the lawn");
	await owner.chats.startTask({ taskId });
	expect(await reminders("Water the lawn")).toBe(1);
});

test("a reminder is not posted again when the task changes hands", async () => {
	const { taskId } = await dueReminder("Pay the rent");
	await owner.chats.updateTask({
		taskId,
		patch: { assignee: shared.ownersDev },
	});
	expect(await reminders("Pay the rent")).toBe(1);
});

test("a reminder set to a new time is posted again when that time comes", async () => {
	const { taskId, at } = await dueReminder("Call the bank");
	const next = new Date(at.getTime() + 60 * 60_000);
	await owner.chats.updateTask({
		taskId,
		patch: { scheduledAt: next.toISOString() },
	});
	const [task] = await db
		.select({ version: chatsTasks.scheduleVersion })
		.from(chatsTasks)
		.where(eq(chatsTasks.taskId, taskId));
	const later = new Date(next.getTime() + 1_000);
	deps.now = () => later;
	await fireTask(deps, taskId, task?.version ?? 0, later);
	expect(await reminders("Call the bank")).toBe(2);
});

test("a deleted task takes its thread, its turns and its session with it, and its Dev is free", async () => {
	const { group, dev } = await newDev("Deleter");
	const taskId = await newTask(group.id, { title: "Old idea" });
	const thread = await threadAbout(taskId);
	const { turn } = await beginTurn();
	const session = await openSession(dev.id, turn);
	await personSays(thread, "Drop it?");

	await owner.chats.deleteTask({ taskId });
	expect(await threadsAbout(taskId)).toEqual([]);
	expect(
		await db
			.select({ id: chatsTurns.id })
			.from(chatsTurns)
			.where(eq(chatsTurns.agentId, dev.id)),
	).toEqual([]);
	expect(deletedLogs).toEqual([session.id]);
	const [free] = await db
		.select({ status: chatsAgents.status })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, dev.id));
	expect(free?.status).toBe("stopped");
});

test("nobody sees the thread of a task that was deleted outside the chats", async () => {
	const { group } = await newDev("Outside");
	const taskId = await newTask(group.id, { title: "Gone" });
	const thread = await threadAbout(taskId);
	const listed = async () => [
		...(await owner.chats.threads.list({ groupId: group.id })).threads,
		...(await currentThreads([group.id], 5)),
	];
	expect(await listed()).toHaveLength(2);
	await db
		.update(tasks)
		.set({ deletedAt: new Date() })
		.where(eq(tasks.id, taskId));
	expect(await listed()).toEqual([]);
	expect(await findThread(thread.id)).toBeNull();
});

test("with the flag off a task and a comment on it run in the main chat, and no thread is made", async () => {
	runsOutside = false;
	const { group } = await newDev("Plain");
	const taskId = await newTask(group.id, { title: "File the report" });
	const { turn, text } = await runTurn("Filed.");
	expect(turn.threadId).toBeNull();
	expect(text).toContain("your final message goes on the task as your note");
	expect(await saidInMain(group.id)).toEqual([
		"Added a task: File the report",
		"Marked it done: File the report",
	]);
	await owner.chats.commentOnTask({ taskId, text: "Thanks" });
	expect(await turnRow()).toMatchObject({
		startedBy: "task_comment",
		threadId: null,
	});
	await expect(
		owner.chats.threads.ofTask({ taskId, groupId: group.id }),
	).rejects.toMatchObject({
		code: "NOT_FOUND",
	});
	expect(await threadsAbout(taskId)).toEqual([]);
	expect(
		await db
			.select({ kind: chatsTaskNotes.kind })
			.from(chatsTaskNotes)
			.where(
				and(
					eq(chatsTaskNotes.taskId, taskId),
					eq(chatsTaskNotes.text, "Filed."),
				),
			),
	).toEqual([{ kind: "progress" }]);
	expect(published.map((event) => event.type)).not.toContain("thread.created");
});
