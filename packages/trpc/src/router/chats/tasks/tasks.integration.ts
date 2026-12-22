import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { stub } from "../../../../test/stub";

const published: string[] = [];
mock.module("../publish", () => ({
	publishChats: (_channel: string, data: { type: string }) => {
		published.push(data.type);
	},
}));

const { db, dbWs } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const { chatsMessages, chatsTasks, members, organizations, tasks, users } =
	await import("@superset/db/schema");
const { asc, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { postDevMessage, settleTurn } = await import("../turns/engine");
const { inlineTurnRuns } = await import("../turns/inline-runs");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { generateBoxKeys } = await import("../turns/box-tokens");
const { armMissedTasks, fireTask } = await import("./chat-tasks");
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
	await dbWs.$client.end?.().catch(() => {});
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

test("a small bootstrap brings open tasks and carried ones, and doneTasks pages the rest", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Lists",
		color: "#F2B23E",
		description: "Keeps lists",
	});
	const other = await owner.chats.createDev({
		organizationId: ORG,
		name: "Other",
		color: "#F2B23E",
		description: "Keeps another list",
	});
	const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
	const add = async (groupId: string, title: string) => {
		const { task } = await owner.chats.createTask({
			groupId,
			task: { title, assignee: "me" },
		});
		return task?.id ?? "";
	};
	const addDone = async (groupId: string, title: string, days: number) => {
		const taskId = await add(groupId, title);
		await owner.chats.updateTask({ taskId, patch: { status: "done" } });
		await db
			.update(tasks)
			.set({ completedAt: daysAgo(days) })
			.where(eq(tasks.id, taskId));
		return taskId;
	};
	await addDone(group.id, "ages ago", 90);
	const untimed = await addDone(group.id, "no completion time", 60);
	await db
		.update(tasks)
		.set({ completedAt: null, updatedAt: daysAgo(40) })
		.where(eq(tasks.id, untimed));
	const deleted = await addDone(group.id, "deleted", 3);
	await owner.chats.deleteTask({ taskId: deleted });
	await addDone(group.id, "lately", 2);
	await add(group.id, "open");
	await addDone(group.id, "on the last card", 50);
	await addDone(other.group.id, "elsewhere", 1);
	await add(other.group.id, "open elsewhere");

	const here = new Set([group.id, other.group.id]);
	const titles = (found: { title: string; groupId: string }[]) =>
		found.filter((task) => here.has(task.groupId)).map((task) => task.title);
	const small = await owner.chats.bootstrap({
		organizationId: ORG,
		lastMessageOnly: true,
	});
	expect(titles(small.tasks)).toEqual([
		"open elsewhere",
		"open",
		"on the last card",
	]);
	await db.delete(chatsMessages).where(eq(chatsMessages.taskId, untimed));
	const full = await owner.chats.bootstrap({ organizationId: ORG });
	expect(titles(full.tasks)).toEqual([
		"open elsewhere",
		"elsewhere",
		"on the last card",
		"open",
		"lately",
		"ages ago",
	]);

	const page = (cursor?: { at: string; id: string }) =>
		owner.chats.doneTasks({
			organizationId: ORG,
			groupId: group.id,
			limit: 2,
			cursor,
		});
	const first = await page();
	expect(titles(first.tasks)).toEqual(["lately", "no completion time"]);
	const second = await page(first.nextCursor ?? undefined);
	expect(titles(second.tasks)).toEqual(["on the last card", "ages ago"]);
	expect(second.nextCursor).toBeNull();
	const all = await owner.chats.doneTasks({ organizationId: ORG });
	expect(titles(all.tasks).slice(0, 2)).toEqual(["elsewhere", "lately"]);
	expect(
		owner.chats.doneTasks({
			organizationId: ORG,
			groupId: crypto.randomUUID(),
		}),
	).rejects.toMatchObject({ code: "NOT_FOUND" });
});
