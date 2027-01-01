import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const published: string[] = [];
stub(await import("../publish"), {
	publishChats: (_channel: string, data: { type: string }) => {
		published.push(data.type);
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const { chatsMessages, chatsTasks, chatsTurns, members, organizations, users } =
	await import("@superset/db/schema");
const { asc, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { claimTurn, postDevMessage, settleTurn, TURN_WAIT_MS } = await import(
	"../turns/engine"
);
const { inlineTurnRuns } = await import("../turns/inline-runs");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { generateBoxKeys } = await import("../turns/box-tokens");
const { armMissedTasks, chatTaskDetail, devActor, fireTask, updateChatTask } =
	await import("./chat-tasks");
const keys = generateBoxKeys();

type TurnDeps = import("../turns/engine").TurnDeps;
type TurnStart = import("../turns/boxes").TurnStart;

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

const started: TurnStart[] = [];
let runs: ReturnType<typeof inlineTurnRuns>;
let deps: TurnDeps;

async function startedTurn(count: number): Promise<TurnStart> {
	for (let tries = 0; tries < 400 && started.length < count; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	const turn = started[count - 1];
	if (!turn) throw new Error(`turn ${count} never reached the runner`);
	return turn;
}

async function thread(groupId: string) {
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId))
		.orderBy(asc(chatsMessages.createdAt));
	return rows.map(
		(row) =>
			`${row.authorAgentId ? "dev" : row.authorId ? "person" : "note"}${row.taskId ? " (card)" : ""}: ${row.text}`,
	);
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Tasks Org", slug: `chat-tasks-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Ada",
		email: `chat-tasks-${suffix}@example.com`,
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
	started.length = 0;
	published.length = 0;
	runs = inlineTurnRuns(() => deps);
	deps = {
		boxes: memoryBoxes(),
		runner: {
			start: async (_box, turn) => {
				started.push(turn);
			},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: runs,
		flags: { isFeatureEnabled: async () => false },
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
	await db.delete(users).where(inArray(users.id, [OWNER]));
});

test("a Dev reaches a task of a chat it is not in only when its owner asks", async () => {
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Private plans",
	});
	const { task } = await owner.chats.createTask({
		groupId: group.id,
		task: { title: "Pay the lawyer" },
	});
	const taskId = task?.id ?? "";
	const mine = await owner.chats.createDev({
		organizationId: ORG,
		name: "Mine",
		color: "#F2B23E",
		description: "Plans",
	});
	const other = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Everyone",
	});
	const read = async (agentId: string) =>
		chatTaskDetail(
			await devActor({
				agentId,
				turnId: crypto.randomUUID(),
				userId: OWNER,
			}),
			taskId,
		).then(
			(detail) => detail.task.title,
			(error: { code?: string }) => error.code,
		);
	expect(await read(mine.dev.id)).toBe("Pay the lawyer");
	expect(await read(other.dev.id)).toBe("forbidden");
});

test("a task in a 1:1 is its Dev's: it runs as a turn, its last words are the task's note, and it ends done", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Notes",
		color: "#F2B23E",
		description: "Writes notes",
	});
	const sent = await owner.chats.sendMessage({
		groupId: group.id,
		text: "/task summarise the launch notes",
		task: { title: "summarise the launch notes" },
	});
	expect(sent.task).toMatchObject({
		title: "summarise the launch notes",
		status: "todo",
		assigneeDevId: dev.id,
		assigneeId: null,
	});
	const taskId = sent.task?.id ?? "";

	const turn = await startedTurn(1);
	expect(turn.text.split("\n")[0]).toBe("## Task");
	const [row] = await db
		.select({ startedBy: chatsTurns.startedBy })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turn.turnId));
	expect(row?.startedBy).toBe("task");
	expect(turn.text).toContain(`Task: ${taskId} "summarise the launch notes"`);
	expect(turn.checkReply).toBe(false);
	expect(await postDevMessage(turn, { text: "done", endsTurn: true })).toBe(
		"task",
	);
	await postDevMessage(turn, { text: "Summary is ready.", endsTurn: false });
	await settleTurn(deps, turn, { answer: "Three themes, in the summary." });
	await runs.idle();

	expect(await thread(group.id)).toEqual([
		"person (card): /task summarise the launch notes",
		"dev: Summary is ready.",
		"dev (card): Marked it done: summarise the launch notes",
	]);
	const { activity } = await owner.chats.taskActivity({ taskId });
	expect(activity.map((entry) => entry.kind)).toEqual([
		"created",
		"assigned",
		"started",
		"progress",
		"done",
	]);
	expect(activity[3]?.text).toBe("Three themes, in the summary.");
	const after = await owner.chats.bootstrap({ organizationId: ORG });
	expect(after.tasks.find((task) => task.id === taskId)?.status).toBe("done");
	expect(published).toContain("task.updated");
});

test("a Dev that moves a task's status posts one card for it; a person who moves it posts none", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Mover",
		color: "#F2B23E",
		description: "Moves tasks",
	});
	const sent = await owner.chats.sendMessage({
		groupId: group.id,
		text: "/task book the venue",
		task: { title: "book the venue", assignee: "me" },
	});
	const taskId = sent.task?.id ?? "";
	await owner.chats.updateTask({ taskId, patch: { status: "done" } });
	await owner.chats.updateTask({ taskId, patch: { status: "todo" } });
	const actor = { kind: "dev" as const, agentId: dev.id, userId: OWNER };
	await updateChatTask(deps, actor, taskId, { title: "book the big venue" });
	await updateChatTask(deps, actor, taskId, { status: "done" });
	await updateChatTask(deps, actor, taskId, { status: "done" });

	expect(await thread(group.id)).toEqual([
		"person (card): /task book the venue",
		"dev (card): Marked it done: book the big venue",
	]);
	const after = await owner.chats.bootstrap({ organizationId: ORG });
	const cards = after.messages.filter(
		(message) => message.groupId === group.id && message.authorDevId,
	);
	expect(cards).toEqual([
		expect.objectContaining({
			authorDevId: dev.id,
			taskId,
			taskChange: { status: "done" },
		}),
	]);
});

test("a comment whose turn gets no run keeps the comment, and its turn ends with a note", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Commented",
		color: "#F2B23E",
		description: "Reads comments",
	});
	const sent = await owner.chats.sendMessage({
		groupId: group.id,
		text: "/task tidy the notes",
		task: { title: "tidy the notes" },
	});
	const taskId = sent.task?.id ?? "";
	const turn = await startedTurn(1);
	await settleTurn(deps, turn, { answer: "" });
	await runs.idle();

	deps.turnRuns = {
		...runs,
		start: async () => {
			throw new Error("no runs today");
		},
	};
	await owner.chats.commentOnTask({ taskId, text: "also the old ones" });
	const open = await db
		.select({ status: chatsTurns.status, error: chatsTurns.error })
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, dev.id))
		.orderBy(asc(chatsTurns.createdAt));
	expect(open.at(-1)).toEqual({
		status: "ended",
		error: "it could not start",
	});
	expect((await thread(group.id)).at(-1)).toContain(
		"couldn't reply: it could not start",
	);
});

test("a task whose turn gave up waiting for its busy Dev says so in the chat and on the task", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Busy",
		color: "#F2B23E",
		description: "Has a lot on",
	});
	deps.turnRuns = {
		...runs,
		start: async () => ({ outcome: async () => ({ cancelled: true }) }),
	};
	const sent = await owner.chats.sendMessage({
		groupId: group.id,
		text: "/task file the report",
		task: { title: "file the report" },
	});
	const taskId = sent.task?.id ?? "";
	const [queued] = await db
		.update(chatsTurns)
		.set({ createdAt: new Date(Date.now() - TURN_WAIT_MS) })
		.where(eq(chatsTurns.taskId, taskId))
		.returning({ id: chatsTurns.id });
	await db.insert(chatsTurns).values({
		agentId: dev.id,
		groupId: group.id,
		status: "running",
		startedAt: new Date(),
	});
	expect(await claimTurn(deps, queued?.id ?? "")).toEqual({
		kind: "done",
		outcome: { error: "it was busy for too long", busy: true },
	});
	expect((await thread(group.id)).at(-1)).toBe(
		"note: Busy couldn't reply: it was busy for too long",
	);
	const { activity } = await owner.chats.taskActivity({ taskId });
	expect(activity.at(-1)).toMatchObject({
		kind: "failed",
		text: "it was busy for too long",
	});
});

test("a person's comment on a function Dev's task wakes it with a Task comment turn of its own", async () => {
	const woken: string[] = [];
	deps.flags = { isFeatureEnabled: async () => true };
	deps.turnRuns = {
		...runs,
		start: async (turnId) => {
			woken.push(turnId);
			return { outcome: async () => ({ cancelled: true }) };
		},
	};
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Invoices",
		color: "#F2B23E",
		description: "Sends invoices",
	});
	const sent = await owner.chats.sendMessage({
		groupId: group.id,
		text: "/task send the invoice",
		task: { title: "send the invoice" },
	});
	const taskId = sent.task?.id ?? "";
	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: new Date() })
		.where(eq(chatsTurns.taskId, taskId));
	woken.length = 0;

	await owner.chats.commentOnTask({ taskId, text: "use the new address" });
	expect(woken).toHaveLength(1);
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.id, woken[0] ?? ""));
	expect(turn).toMatchObject({
		agentId: dev.id,
		groupId: group.id,
		userId: OWNER,
		runtime: "function",
		status: "queued",
		startedBy: "task_comment",
		taskId: null,
		messageId: null,
	});
	expect(turn?.prompt).toStartWith("## Task comment");
	expect(turn?.prompt).toContain("use the new address");
});

test("a person's task with a time posts a reminder card when the time comes, once", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Clock",
		color: "#F2B23E",
		description: "Keeps time",
	});
	const at = new Date(Date.now() + 60 * 60_000);
	const { task } = await owner.chats.createTask({
		groupId: group.id,
		task: {
			title: "call the venue",
			assignee: "me",
			scheduledAt: at.toISOString(),
			remind: true,
		},
	});
	expect(task).toMatchObject({ assigneeId: OWNER, assigneeDevId: null });
	const taskId = task?.id ?? "";
	const later = new Date(at.getTime() + 1_000);
	await fireTask(deps, taskId, 0, later);
	await fireTask(deps, taskId, 0, later);
	await runs.idle();
	expect(started).toEqual([]);
	expect(await thread(group.id)).toEqual([
		"person (card): Added a task: call the venue",
		`note (card): Reminder: call the venue <@user:${OWNER}>`,
	]);
	await owner.chats.deleteTask({ taskId });
	expect(await thread(group.id)).toEqual([]);
});

test("a Dev's task that is in progress with no turn running still gets its turn when its time comes", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Check",
		color: "#F2B23E",
		description: "Checks back",
	});
	const { task } = await owner.chats.createTask({
		groupId: group.id,
		task: {
			title: "check the build",
			scheduledAt: new Date(Date.now() + 60 * 60_000).toISOString(),
		},
	});
	expect(task).toMatchObject({ assigneeDevId: dev.id, status: "todo" });
	const taskId = task?.id ?? "";
	await owner.chats.updateTask({ taskId, patch: { status: "in_progress" } });
	await db
		.update(chatsTasks)
		.set({ scheduledAt: new Date(Date.now() - 1_000) })
		.where(eq(chatsTasks.taskId, taskId));
	expect(started).toEqual([]);

	await fireTask(deps, taskId, 0);
	const turn = await startedTurn(1);
	expect(turn.text.split("\n")[0]).toBe("## Scheduled task");
	await settleTurn(deps, turn, { answer: "Still building." });
	await runs.idle();
});

test("where times are durable runs, a near time gets a short run, and a time that passed is handled once: not while another handles it, and not again after an edit", async () => {
	const scheduled: string[] = [];
	let fails = true;
	deps.taskRuns = {
		swept: true,
		schedule: async (taskId) => {
			if (fails) throw new Error("no run");
			scheduled.push(taskId);
		},
	};
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Late",
		color: "#F2B23E",
		description: "Keeps time",
	});
	const at = new Date(Date.now() + 5 * 60_000);
	const { task } = await owner.chats.createTask({
		groupId: group.id,
		task: {
			title: "water the plants",
			assignee: "me",
			scheduledAt: at.toISOString(),
			remind: true,
		},
	});
	const taskId = task?.id ?? "";
	expect(scheduled).toEqual([]);
	fails = false;
	await armMissedTasks(deps, new Date(), group.id);
	expect(scheduled).toEqual([taskId]);

	const later = new Date(at.getTime() + 1_000);
	const claimedAt = (armingAt: Date) =>
		db
			.update(chatsTasks)
			.set({ armingAt })
			.where(eq(chatsTasks.taskId, taskId));
	await claimedAt(new Date());
	await armMissedTasks(deps, later, group.id);
	expect(await thread(group.id)).toHaveLength(1);
	await claimedAt(new Date(Date.now() - 3 * 60_000));
	await armMissedTasks(deps, later, group.id);
	await armMissedTasks(deps, later, group.id);
	await db
		.update(chatsTasks)
		.set({ scheduledAt: new Date(Date.now() - 1_000) })
		.where(eq(chatsTasks.taskId, taskId));
	await owner.chats.updateTask({ taskId, patch: { remind: false } });
	await armMissedTasks(deps, later, group.id);
	expect(scheduled).toEqual([taskId]);
	expect(await thread(group.id)).toEqual([
		"person (card): Added a task: water the plants",
		`note (card): Reminder: water the plants <@user:${OWNER}>`,
	]);
});

test("the sweep takes a Dev's task from shortly before 09:00 UTC on its due date, and not the rest of the day", async () => {
	deps.taskRuns = { swept: true, schedule: async () => {} };
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Morning",
		color: "#F2B23E",
		description: "Starts at nine",
	});
	const due = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
	await owner.chats.createTask({
		groupId: group.id,
		task: { title: "send the report", assignee: dev.id, due },
	});
	const handledAt = async (time: string) =>
		(await armMissedTasks(deps, new Date(`${due}T${time}Z`), group.id)).handled;
	expect(await handledAt("00:00:00")).toBe(0);
	expect(await handledAt("08:52:59")).toBe(0);
	expect(await handledAt("08:53:00")).toBe(1);
	expect(await handledAt("10:00:00")).toBe(0);
});

test("a task made outside the chats is added to one chat, once, with its card", async () => {
	const { insertTask } = await import("../../task/task");
	const { task: outside } = await insertTask({
		organizationId: ORG,
		creatorId: OWNER,
		input: {
			title: "renew the domain",
			description: null,
			priority: "none",
			assigneeId: OWNER,
			dueDate: null,
		},
	});
	const taskId = outside?.id ?? "";
	const dev = { organizationId: ORG, color: "#F2B23E", description: "Ops" };
	const first = await owner.chats.createDev({ ...dev, name: "Ops" });
	const second = await owner.chats.createDev({ ...dev, name: "Ops two" });

	const { task } = await owner.chats.importTask({
		groupId: first.group.id,
		taskId,
	});
	expect(task).toMatchObject({
		id: taskId,
		title: "renew the domain",
		assigneeId: OWNER,
		assigneeDevId: null,
	});
	await owner.chats.importTask({ groupId: first.group.id, taskId });
	expect(await thread(first.group.id)).toEqual([
		"person (card): Added a task: renew the domain",
	]);
	expect(
		owner.chats.importTask({ groupId: second.group.id, taskId }),
	).rejects.toMatchObject({ code: "CONFLICT" });
	await runs.idle();
	expect(started).toEqual([]);
});
