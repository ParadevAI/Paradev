import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../../test/stub";

const published: { channel: string; type: string }[] = [];
stub(await import("../../publish"), {
	publishChats: (channel: string, data: { type: string }) => {
		published.push({ channel, ...data });
	},
});

const { posthog } = await import("../../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const { db } = await import("@superset/db/client");
const {
	chatsHelpers,
	chatsMessages,
	chatsQuestions,
	chatsSessions,
	chatsThreads,
	chatsTurns,
	members,
	organizations,
	tasks,
	users,
} = await import("@superset/db/schema");
const { and, eq, inArray, isNull } = await import("drizzle-orm");
const { chatsRouter } = await import("../../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../../trpc");
const {
	beginFunctionTurn,
	claimTurn,
	enqueueTurn,
	finishTurn,
	functionTurnInput,
	postedInTurn,
} = await import("../../turns/engine");
const { handleBoxRequest } = await import("../../turns/box-api");
const { generateBoxKeys, signTurnToken } = await import(
	"../../turns/box-tokens"
);
const { askQuestion } = await import("../../turns/questions");
const { setChatsTurnRuntime } = await import("../../turns/runtime");
const { memoryBoxes } = await import("../../turns/scripted");
const { findChatTask } = await import("../../tasks/task-store");
const { JOIN_MS } = await import("../attention");
const { LOOP_OUTSIDE_FLAG } = await import("../../turns/loop-outside");
const { openThread } = await import("../threads");
const { controlsThreads, STARTS_MAX, stepThreads } = await import("./control");

type TurnDeps = import("../../turns/engine").TurnDeps;
type NewTurn = typeof chatsTurns.$inferInsert;
type DevPlace = { agentId: string; groupId: string };

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER];
const suffix = Date.now();
const keys = await generateBoxKeys();
let runsOutside = true;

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

const deps: TurnDeps = {
	boxes: memoryBoxes(),
	runner: {
		start: async () => {},
		cancel: async () => {},
		busy: async () => false,
	},
	turnRuns: {
		start: async () => ({ outcome: async () => ({ cancelled: true }) }),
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
	} as TurnDeps["flags"],
	boxKeys: async () => keys,
	boxApiUrl: "http://api.test",
	fauxModel: true,
	greets: false,
	idleTimeoutMs: 60_000,
};

beforeAll(async () => {
	setChatsTurnRuntime(deps);
	await db.insert(organizations).values({
		id: ORG,
		name: "Thread Control",
		slug: `thread-control-${suffix}`,
	});
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `thread-control-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		PEOPLE.map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
});

beforeEach(() => {
	published.length = 0;
	runsOutside = true;
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

async function devOf(caller: typeof owner): Promise<DevPlace> {
	const { dev, group } = await caller.chats.createDev({
		organizationId: ORG,
		name: `Scout ${crypto.randomUUID().slice(0, 6)}`,
		color: "#F2B23E",
		description: "Does things",
	});
	return { agentId: dev.id, groupId: group.id };
}

async function groupsDev(): Promise<DevPlace> {
	const { dev, group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Support",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	return { agentId: dev.id, groupId: group.id };
}

async function turnIn(dev: DevPlace, values: Partial<NewTurn> = {}) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.agentId,
			groupId: dev.groupId,
			userId: OWNER,
			startedBy: "message",
			status: "running",
			runtime: "function",
			startedAt: new Date(),
			prompt: "x",
			...values,
		})
		.returning();
	if (!turn) throw new Error("no turn");
	return turn;
}

/** A turn of the main conversation, with the tool as its step has it. */
async function mainTurn(dev: DevPlace, values: Partial<NewTurn> = {}) {
	const turn = await turnIn(dev, values);
	const claims = {
		agentId: turn.agentId,
		groupId: turn.groupId,
		threadId: turn.threadId,
		userId: turn.userId,
		turnId: turn.id,
	};
	return { claims, threads: stepThreads(deps, claims) };
}

async function threadOf(
	{ groupId }: { groupId: string },
	title: string,
	agentId: string | null,
) {
	const { thread, message } = await openThread(
		{ groupId, title, agentId, createdBy: OWNER },
		{ authorId: OWNER, text: title },
	);
	return { ...thread, first: message };
}

const code = (call: Promise<unknown>) =>
	call.then(
		() => "accepted",
		(error: { code?: string }) => error.code,
	);

const turnsIn = (threadId: string) =>
	db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.threadId, threadId))
		.orderBy(chatsTurns.createdAt);

const messagesIn = (threadId: string) =>
	db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.threadId, threadId))
		.orderBy(chatsMessages.createdAt);

/** What the turn's Dev reads, once its run claimed it. */
async function inputOf(turnId: string | undefined) {
	expect(await claimTurn(deps, turnId ?? "")).toMatchObject({ kind: "run" });
	const input = await functionTurnInput(deps, turnId ?? "");
	return typeof input === "object" ? (input?.text ?? "") : "";
}

const ask = (turn: typeof chatsTurns.$inferSelect, title: string) =>
	askQuestion(
		{
			agentId: turn.agentId,
			groupId: turn.groupId,
			threadId: turn.threadId,
			userId: turn.userId,
			turnId: turn.id,
		},
		{
			kind: "select",
			title,
			body: "",
			options: [{ label: "Joint" }, { label: "Mine" }],
			parts: [],
			allowOther: false,
			placeholder: "",
		},
		{ turnWaiting: false },
	);

test("list shows the chat's threads with their state, filters by it and pages; read shows messages and open questions", async () => {
	const dev = await devOf(owner);
	const done = await threadOf(dev, "Done", dev.agentId);
	const waiting = await threadOf(dev, "Waiting", dev.agentId);
	const running = await threadOf(dev, "Running", dev.agentId);
	const asking = await threadOf(dev, "Asking", dev.agentId);
	await turnIn(dev, { threadId: waiting.id, status: "queued" });
	await turnIn(dev, { threadId: running.id });
	await ask(await turnIn(dev, { threadId: asking.id }), "Which account?");
	const { threads } = await mainTurn(dev);

	const { threads: all, total } = await threads.list({});
	expect(total).toBe(4);
	expect(
		Object.fromEntries(all.map(({ title, state }) => [title, state])),
	).toEqual({
		Done: "done",
		Waiting: "waiting",
		Running: "running",
		Asking: "needs-you",
	});
	expect(all.find(({ id }) => id === done.id)).toMatchObject({
		about: "started by Person 0",
		link: expect.stringMatching(
			new RegExp(`/chats/${dev.groupId}/threads/${done.id}$`),
		),
	});
	expect(await threads.list({ status: "waiting" })).toMatchObject({
		threads: [{ id: waiting.id }],
		total: 1,
		nextOffset: null,
	});
	expect(await threads.list({ limit: 3 })).toMatchObject({ nextOffset: 3 });

	const read = await threads.read(asking.id.slice(0, 8), {});
	expect(read.messages[0]).toMatchObject({
		author: "Person 0",
		text: "Asking",
	});
	expect(read.questions).toEqual([
		{
			title: "Which account?",
			parts: [{ title: "Which account?", options: ["Joint", "Mine"] }],
			for: "Person 0",
		},
	]);
});

test("a thread's turn, a turn where threads are off and another chat's thread are refused", async () => {
	const dev = await devOf(owner);
	const other = await devOf(owner);
	const thread = await threadOf(dev, "Rent", dev.agentId);
	const elsewhere = await threadOf(other, "Bills", other.agentId);

	const inThread = await mainTurn(dev, { threadId: thread.id });
	expect(await code(inThread.threads.list({}))).toBe("in_thread");
	expect(await code(inThread.threads.start("More", "c1"))).toBe("in_thread");
	expect(
		await controlsThreads(deps, {
			groupId: dev.groupId,
			threadId: thread.id,
			parentTurnId: null,
		}),
	).toBe(false);

	const { threads } = await mainTurn(dev);
	expect(
		await Promise.all([
			code(threads.read(elsewhere.id, {})),
			code(threads.send(elsewhere.id, "Hi", "c2")),
			code(threads.stop(elsewhere.id)),
		]),
	).toEqual(["not_found", "not_found", "not_found"]);
	expect(await messagesIn(elsewhere.id)).toHaveLength(1);

	const main = { groupId: dev.groupId, threadId: null, parentTurnId: null };
	expect(await controlsThreads(deps, main)).toBe(true);
	runsOutside = false;
	expect(await controlsThreads(deps, main)).toBe(false);
	expect(await code(threads.list({}))).toBe("threads_off");
});

test("a turn no person started reads threads and changes none", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Rent", dev.agentId);
	const notice = await mainTurn(dev, { startedBy: "notice" });
	expect((await notice.threads.list({})).total).toBe(1);
	expect(await code(notice.threads.start("More", "c1"))).toBe("not_a_person");
	expect(await code(notice.threads.send(thread.id, "Hi", "c2"))).toBe(
		"not_a_person",
	);
	expect(await code(notice.threads.stop(thread.id))).toBe("not_a_person");
	const replaced = await mainTurn(dev, { superseded: true });
	expect(await code(replaced.threads.stop(thread.id))).toBe("not_a_reply");
});

test("send posts as the Dev, closes the question and gives the thread one turn for the person who asked", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Rent", dev.agentId);
	const asked = await turnIn(dev, { threadId: thread.id });
	await ask(asked, "Which account?");
	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(eq(chatsTurns.id, asked.id));
	const { claims, threads } = await mainTurn(dev);
	published.length = 0;
	const sent = await threads.send(thread.id, "Alice says: the joint one", "c1");
	expect(sent).toMatchObject({
		actedOnBy: "you",
		closedQuestions: ["Which account?"],
		thread: { id: thread.id, state: "waiting" },
	});
	await threads.send(thread.id, "Alice says: the joint one", "c1");

	const posted = (await messagesIn(thread.id)).filter(
		(message) => message.turnId === claims.turnId,
	);
	expect(posted).toHaveLength(1);
	expect(posted[0]).toMatchObject({
		authorAgentId: dev.agentId,
		text: "Alice says: the joint one",
	});
	const [queued, ...more] = (await turnsIn(thread.id)).filter(
		(turn) => turn.status === "queued",
	);
	expect(more).toEqual([]);
	expect(queued).toMatchObject({
		messageId: posted[0]?.id,
		userId: OWNER,
		agentId: dev.agentId,
	});
	const input = await inputOf(queued?.id);
	expect(input).toContain(
		"From: you, from the chat's main conversation, for Person 0",
	);
	expect(input).toContain("the joint one");
});

test("a message sent to a thread keeps the person's message it cut off there", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Pay the rent", dev.agentId);
	await enqueueTurn(deps, {
		agentId: dev.agentId,
		groupId: dev.groupId,
		threadId: thread.id,
		messageId: thread.first.id,
	});
	const { threads } = await mainTurn(dev);
	await threads.send(thread.id, "And the power bill", "c1");
	const turn = (await turnsIn(thread.id)).at(-1);
	const input = await inputOf(turn?.id);
	expect(input).toContain("- Person 0: Pay the rent");
});

test("an event that comes into a thread between two messages is no reply to the first", async () => {
	const dev = await devOf(owner);
	const said = (text: string) => ({ authorAgentId: dev.agentId, text });
	const { thread } = await openThread(
		{
			groupId: dev.groupId,
			agentId: dev.agentId,
			title: "Fix the deploy",
			automationRunId: crypto.randomUUID(),
		},
		{ ...said("The deploy failed"), automationRunId: crypto.randomUUID() },
	);
	const place = { groupId: dev.groupId, threadId: thread.id };
	await owner.chats.sendMessage({ ...place, text: "Is it the database?" });
	await db.insert(chatsMessages).values({
		...place,
		...said("The deploy failed again"),
		automationRunId: crypto.randomUUID(),
	});
	await owner.chats.sendMessage({ ...place, text: "Or the network?" });
	const input = await inputOf((await turnsIn(thread.id)).at(-1)?.id);
	expect(input).toContain("- Person 0: Is it the database?");
});

test("work that was stopped does not come back with the next message, nor what it had replaced", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Backups", dev.agentId);
	const place = { groupId: dev.groupId, threadId: thread.id };
	await owner.chats.sendMessage({ ...place, text: "Delete the old backups" });
	await owner.chats.sendMessage({ ...place, text: "And their logs" });
	const { threads } = await mainTurn(dev);
	await threads.stop(thread.id);
	await threads.send(thread.id, "List the backups by size", "c1");
	const input = await inputOf((await turnsIn(thread.id)).at(-1)?.id);
	expect(input).toContain("List the backups by size");
	expect(input).not.toContain("cut off");
});

test("in a group a member's own Dev is not driven by another person, and a thread with no Dev only gets the message", async () => {
	const dev = await groupsDev();
	const theirs = await devOf(member);
	await member.chats.addDevToGroup({
		groupId: dev.groupId,
		devId: theirs.agentId,
	});
	const thread = await threadOf(dev, "Private work", theirs.agentId);
	const { threads } = await mainTurn(dev);
	expect(await code(threads.send(thread.id, "Do more", "c1"))).toBe(
		"not_yours",
	);
	expect(await messagesIn(thread.id)).toHaveLength(1);

	const people = await threadOf(dev, "Lunch", null);
	expect(await threads.send(people.id, "Noon?", "c2")).toMatchObject({
		actedOnBy: null,
	});
	expect(await turnsIn(people.id)).toEqual([]);
});

test("start opens a thread the Dev works in, once per call, and a turn starts only so many", async () => {
	const dev = await devOf(owner);
	const { threads } = await mainTurn(dev);
	published.length = 0;
	const started = await threads.start("Compare flights to Lisbon", "c0");
	expect(started.thread).toMatchObject({
		title: "Compare flights to Lisbon",
		state: "waiting",
		about: "started by you",
	});
	expect(
		published.filter(({ type }) =>
			["thread.created", "message.created", "thread.event"].includes(type),
		),
	).toMatchObject([
		{ type: "thread.created", message: { text: "Compare flights to Lisbon" } },
		{ type: "thread.event", event: { type: "turn.queued" } },
	]);
	const again = await threads.start("Compare flights to Lisbon", "c0");
	expect(again.thread.id).toBe(started.thread.id);
	expect(await turnsIn(started.thread.id)).toHaveLength(1);

	const more = await Promise.all(
		Array.from({ length: STARTS_MAX + 1 }, (_, i) =>
			code(threads.start(`Work ${i}`, `m${i}`)),
		),
	);
	expect(more.filter((result) => result === "accepted")).toHaveLength(
		STARTS_MAX - 1,
	);
	expect(more.filter((result) => result === "too_many")).toHaveLength(2);
	const opened = await db
		.select({ id: chatsThreads.id })
		.from(chatsThreads)
		.where(eq(chatsThreads.groupId, dev.groupId));
	expect(opened).toHaveLength(STARTS_MAX);
});

test("the person a thread was started for has it unread once the Dev answers there", async () => {
	const dev = await devOf(owner);
	const { threads } = await mainTurn(dev);
	const { thread } = await threads.start("Compare flights to Lisbon", "c1");
	const seen = () => owner.chats.threads.get({ threadId: thread.id });
	expect(await seen()).toMatchObject({ followed: true, unread: 0 });
	expect(
		published
			.map(({ type }) => type)
			.filter((type) => ["thread.created", "thread.followed"].includes(type)),
	).toEqual(["thread.created", "thread.followed"]);
	const [turn] = await turnsIn(thread.id);
	await db.insert(chatsMessages).values({
		groupId: dev.groupId,
		threadId: thread.id,
		authorAgentId: dev.agentId,
		turnId: turn?.id,
		text: "The morning one is cheapest",
	});
	expect(await seen()).toMatchObject({ unread: 1 });
});

test("a send or a start that stopped after its message gets its missing turn once", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Pay the rent", dev.agentId);
	const { claims, threads } = await mainTurn(dev);
	const said = { authorAgentId: dev.agentId, turnId: claims.turnId };
	await db.insert(chatsMessages).values({
		...said,
		groupId: dev.groupId,
		threadId: thread.id,
		text: "From the joint account",
		toolCallId: "send",
	});
	const { thread: begun } = await openThread(
		{
			groupId: dev.groupId,
			agentId: dev.agentId,
			createdByAgentId: dev.agentId,
			title: "Flights",
		},
		{
			...said,
			text: "Flights",
			toolCallId: "start",
			clientId: `thread-start:${claims.turnId}:1`,
		},
	);
	for (const _time of ["first", "again"]) {
		expect(await threads.resume("send")).toMatchObject({
			actedOnBy: "you",
			thread: { id: thread.id, state: "waiting" },
		});
		expect(await threads.resume("start")).toMatchObject({
			actedOnBy: "you",
			thread: { id: begun.id, state: "waiting" },
		});
	}
	expect(await threads.resume("never ran")).toBeNull();
	expect(await turnsIn(thread.id)).toHaveLength(1);
	expect(await turnsIn(begun.id)).toHaveLength(1);
	expect(await owner.chats.threads.get({ threadId: begun.id })).toMatchObject({
		followed: true,
	});
});

test("a question past its time still waits for its answer, for the Dev and for the apps", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Pay the rent", dev.agentId);
	const asked = await turnIn(dev, { threadId: thread.id });
	const question = await ask(asked, "Which account?");
	await db
		.update(chatsQuestions)
		.set({ expiresAt: new Date(Date.now() - 1_000) })
		.where(eq(chatsQuestions.id, question.id));
	await finishTurn(deps, asked.id, { timedOut: false });
	const { threads } = await mainTurn(dev);
	const waiting = () => threads.list({ status: "needs-you" });
	const seen = () => owner.chats.threads.get({ threadId: thread.id });
	expect((await waiting()).total).toBe(1);
	expect((await seen()).questions).toHaveLength(1);
	await owner.chats.answerQuestion({
		questionId: question.id,
		answer: "Joint",
	});
	expect((await waiting()).total).toBe(0);
	expect((await seen()).questions).toEqual([]);
});

test("a question answered with a plain message needs nobody any more, and its card still takes an answer", async () => {
	const dev = await devOf(owner);
	const thread = await threadOf(dev, "Pay the rent", dev.agentId);
	const question = await ask(
		await turnIn(dev, { threadId: thread.id }),
		"Which account?",
	);
	const open = async () =>
		(await owner.chats.threads.get({ threadId: thread.id })).questions.length;
	expect(await open()).toBe(1);
	await db.insert(chatsMessages).values({
		groupId: dev.groupId,
		threadId: thread.id,
		authorId: OWNER,
		text: "The joint one",
	});
	expect(await open()).toBe(0);
	const { threads } = await mainTurn(dev);
	expect((await threads.list({ status: "needs-you" })).total).toBe(0);
	const answered = await owner.chats.answerQuestion({
		questionId: question.id,
		answer: "Joint",
	});
	expect(answered.question).toMatchObject({ status: "answered" });
});

test("a person follows a thread from what the Dev sent there for them, and keeps what is unread in one they follow", async () => {
	const dev = await devOf(owner);
	const { threads } = await mainTurn(dev);
	const seen = (threadId: string) => owner.chats.threads.get({ threadId });
	const { thread: unseen } = await openThread(
		{ groupId: dev.groupId, title: "Refunds", agentId: dev.agentId },
		{ authorAgentId: dev.agentId, text: "Refund for Sam" },
	);
	const known = await threadOf(dev, "Pay the rent", dev.agentId);
	await db.insert(chatsMessages).values({
		groupId: dev.groupId,
		threadId: known.id,
		authorAgentId: dev.agentId,
		text: "It is due on Friday",
	});
	expect(await seen(unseen.id)).toMatchObject({ followed: false });
	await threads.send(unseen.id, "Refund it", "c1");
	await threads.send(known.id, "Pay it on Thursday", "c2");
	expect(await seen(unseen.id)).toMatchObject({ followed: true, unread: 0 });
	expect(await seen(known.id)).toMatchObject({ unread: 2 });
});

test("stop ends only the Dev's own turns and questions there, and says who else works", async () => {
	const dev = await groupsDev();
	const other = await devOf(owner);
	await owner.chats.addDevToGroup({
		groupId: dev.groupId,
		devId: other.agentId,
	});
	const thread = await threadOf(dev, "Launch", dev.agentId);
	const place = { groupId: dev.groupId, threadId: thread.id };
	const mine = await turnIn(dev, place);
	const next = await turnIn(dev, { ...place, status: "queued" });
	const theirs = await turnIn({ ...dev, agentId: other.agentId }, place);
	const elsewhere = await turnIn(dev, {
		threadId: (await threadOf(dev, "Other", dev.agentId)).id,
	});
	await ask(mine, "Ship it?");
	const { claims, threads } = await mainTurn(dev);
	const stopped = await threads.stop(thread.id);
	expect(stopped).toMatchObject({
		runningTurns: 1,
		waitingTurns: 1,
		closedQuestions: ["Ship it?"],
		othersAtWork: [expect.stringContaining("Scout")],
		taskId: null,
	});
	const over = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(
			and(eq(chatsTurns.groupId, dev.groupId), eq(chatsTurns.superseded, true)),
		);
	expect(over.map(({ id }) => id).sort()).toEqual([mine.id, next.id].sort());
	expect([theirs.id, elsewhere.id, claims.turnId]).not.toContain(over[0]?.id);
	const [question] = await db
		.select()
		.from(chatsQuestions)
		.where(eq(chatsQuestions.threadId, thread.id));
	expect(question?.status).toBe("cancelled");
	expect(await claimTurn(deps, next.id)).toMatchObject({ kind: "done" });
	expect(await threads.stop(thread.id)).toMatchObject({
		runningTurns: 0,
		waitingTurns: 0,
		closedQuestions: [],
	});
});

const noticesIn = (dev: DevPlace) =>
	db
		.select()
		.from(chatsTurns)
		.where(
			and(
				eq(chatsTurns.groupId, dev.groupId),
				eq(chatsTurns.startedBy, "notice"),
			),
		);

/** The same server once no more threads join a notice. */
const later: TurnDeps = {
	...deps,
	now: () => new Date(Date.now() + JOIN_MS + 1_000),
};

const statusOf = async (taskId: string) => (await findChatTask(taskId))?.status;

/** A task of the Dev, whose turn runs in the task's thread. */
async function taskAtWork(dev: DevPlace, title: string) {
	const { task } = await owner.chats.createTask({
		groupId: dev.groupId,
		task: { title, assignee: dev.agentId },
	});
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.taskId, task?.id ?? ""));
	if (!task || !turn?.threadId) throw new Error("the task has no turn");
	expect(await claimTurn(deps, turn.id)).toMatchObject({ kind: "run" });
	await beginFunctionTurn(turn, OWNER);
	expect(await statusOf(task.id)).toBe("in_progress");
	return { taskId: task.id, threadId: turn.threadId, turn };
}

test("a task's thread is listed as the task, takes a message for its Dev, and stop says the task stays as it was", async () => {
	const dev = await devOf(owner);
	const { taskId, threadId } = await taskAtWork(dev, "Book the venue");
	const { threads } = await mainTurn(dev);
	expect(await threads.list({})).toMatchObject({
		threads: [
			{
				id: threadId,
				title: "Book the venue",
				state: "running",
				about: `task ${taskId}`,
			},
		],
		total: 1,
	});
	expect(await threads.read(threadId, {})).toMatchObject({ messages: [] });
	expect(await threads.send(threadId, "For 40 people", "c1")).toMatchObject({
		actedOnBy: "you",
		thread: { state: "running" },
	});
	expect(await threads.stop(threadId)).toMatchObject({
		runningTurns: 1,
		waitingTurns: 1,
		taskId,
	});
	const done = (await turnsIn(threadId)).filter((turn) => !turn.superseded);
	expect(done).toEqual([]);
});

test("the thread of a deleted task is not listed or reached, and its question is not told to the main chat", async () => {
	const dev = await devOf(owner);
	const { taskId, threadId, turn } = await taskAtWork(dev, "Book the venue");
	await ask(turn, "Which venue?");
	await finishTurn(deps, turn.id, { timedOut: false });
	const [notice] = await noticesIn(dev);
	expect(notice).toMatchObject({ status: "queued", threadId: null });

	await db
		.update(tasks)
		.set({ deletedAt: new Date() })
		.where(eq(tasks.id, taskId));
	const { threads } = await mainTurn(dev);
	expect(await threads.list({})).toMatchObject({ threads: [], total: 0 });
	expect(await code(threads.read(threadId, {}))).toBe("not_found");
	expect(await claimTurn(later, notice?.id ?? "")).toMatchObject({
		kind: "done",
	});
});

/** Runs `dev task` in a turn, as its box does. */
async function devTask(
	turn: typeof chatsTurns.$inferSelect,
	path: string,
	body: unknown = {},
) {
	const { token } = await signTurnToken(keys, {
		turnId: turn.id,
		agentId: turn.agentId,
		groupId: turn.groupId,
		now: Date.now(),
	});
	const response = await handleBoxRequest(
		{ keys, turns: deps },
		new Request(`http://api.test/cli/tasks/${path}`, {
			method: "POST",
			headers: { "x-dev-turn": token, "x-dev-chat": turn.groupId },
			body: JSON.stringify(body),
		}),
		`/cli/tasks/${path}`,
	);
	expect(response.status).toBe(200);
}

async function endWith(
	turn: typeof chatsTurns.$inferSelect,
	values: { answer?: string; error?: string },
) {
	await db
		.update(chatsTurns)
		.set({ ...values, settledAt: new Date() })
		.where(eq(chatsTurns.id, turn.id));
	await finishTurn(deps, turn.id, { timedOut: false });
}

/** Where the cards for a task put back to do are: its thread, or null for the main conversation. */
const cardsBack = async (taskId: string) =>
	(
		await db
			.select({ threadId: chatsMessages.threadId, text: chatsMessages.text })
			.from(chatsMessages)
			.where(eq(chatsMessages.taskId, taskId))
			.orderBy(chatsMessages.createdAt)
	)
		.filter(({ text }) => text.startsWith("Moved it back"))
		.map(({ threadId }) => threadId);

/** What the notice's turn is told, a line for each thread. */
async function noticeLines(notice: { id: string } | undefined) {
	expect(await claimTurn(later, notice?.id ?? "")).toMatchObject({
		kind: "run",
	});
	const input = await functionTurnInput(later, notice?.id ?? "");
	const text = typeof input === "object" ? (input?.text ?? "") : "";
	return text.split("\n").filter((line) => line.startsWith("- ["));
}

test("a task its Dev puts back as blocked is told once, with the reason", async () => {
	const dev = await devOf(owner);
	const venue = await taskAtWork(dev, "Book the venue");
	await devTask(venue.turn, `${venue.taskId}/update`, { status: "todo" });
	await endWith(venue.turn, { answer: "The venue wants a deposit first" });
	await finishTurn(deps, venue.turn.id, { timedOut: false, retried: true });
	expect(await cardsBack(venue.taskId)).toEqual([venue.threadId]);
	const [notice, ...more] = await noticesIn(dev);
	expect(more).toEqual([]);
	const lines = await noticeLines(notice);
	expect(lines).toHaveLength(1);
	expect(lines[0]).toStartWith("- [Book the venue](");
	expect(lines[0]).toEndWith(
		`/threads/${venue.threadId}): could not be finished and is back in to do: The venue wants a deposit first`,
	);
});

test("a blocked task is not told once a person has read its thread", async () => {
	const dev = await devOf(owner);
	const cake = await taskAtWork(dev, "Order the cake");
	await devTask(cake.turn, `${cake.taskId}/reopen`);
	await endWith(cake.turn, { answer: "No baker is open" });
	const [notice] = await noticesIn(dev);
	expect(notice).toMatchObject({ status: "queued", threadId: null });
	const answer = (await messagesIn(cake.threadId)).at(-1);
	for (const _look of ["first", "again"])
		await owner.chats.threads.markRead({
			threadId: cake.threadId,
			messageId: answer?.id ?? "",
		});
	expect(await claimTurn(later, notice?.id ?? "")).toMatchObject({
		kind: "done",
	});
});

test.each([
	"in 2 hours",
	"in 3 days",
])("a task its Dev puts off, %s, says nothing", async (due) => {
	const dev = await devOf(owner);
	const { taskId, turn } = await taskAtWork(dev, "Call the bank");
	await devTask(turn, `${taskId}/update`, { status: "todo", due });
	await endWith(turn, { answer: "The bank is closed now" });
	expect(await statusOf(taskId)).toBe("todo");
	expect(await cardsBack(taskId)).toEqual([null]);
	expect(await noticesIn(dev)).toEqual([]);
});

test("a task its Dev puts back and only then puts off has its card in the main chat too", async () => {
	const dev = await devOf(owner);
	const { taskId, threadId, turn } = await taskAtWork(dev, "Call the bank");
	await devTask(turn, `${taskId}/update`, { status: "todo" });
	await devTask(turn, `${taskId}/update`, { due: "in 2 hours" });
	await endWith(turn, { answer: "The bank is closed now" });
	expect(await noticesIn(dev)).toEqual([]);
	expect(await cardsBack(taskId)).toEqual([threadId, null]);
});

test("with threads off, a task put back or failed has its card in the chat as before", async () => {
	runsOutside = false;
	const dev = await devOf(owner);
	for (const end of ["put back", "failed"]) {
		const { task } = await owner.chats.createTask({
			groupId: dev.groupId,
			task: { title: `Book the venue, ${end}`, assignee: dev.agentId },
		});
		const taskId = task?.id ?? "";
		const [turn] = await db
			.select()
			.from(chatsTurns)
			.where(eq(chatsTurns.taskId, taskId));
		if (!turn) throw new Error("the task has no turn");
		expect(turn.threadId).toBeNull();
		await claimTurn(deps, turn.id);
		await beginFunctionTurn(turn, OWNER);
		if (end === "put back")
			await devTask(turn, `${taskId}/update`, { status: "todo" });
		await endWith(
			turn,
			end === "failed" ? { error: "it took too long" } : { answer: "Blocked" },
		);
		expect(await cardsBack(taskId)).toEqual([null]);
	}
	expect(await noticesIn(dev)).toEqual([]);
});

test("the card in a task's thread is no reply to the person who wrote there", async () => {
	const dev = await devOf(owner);
	const { taskId, threadId, turn } = await taskAtWork(dev, "Book the venue");
	const place = { groupId: dev.groupId, threadId };
	await owner.chats.sendMessage({ ...place, text: "For 40 people" });
	await devTask(turn, `${taskId}/update`, { status: "todo" });
	expect(await postedInTurn({ ...turn, ...place })).toBe(false);
	await owner.chats.sendMessage({ ...place, text: "And with a garden" });
	await endWith(turn, { answer: "" });
	const input = await inputOf((await turnsIn(threadId)).at(-1)?.id);
	expect(input).toContain("- Person 0: For 40 people");
});

test("a task a person puts back while its Dev works says nothing", async () => {
	const dev = await devOf(owner);
	const { taskId, turn } = await taskAtWork(dev, "Pick a colour");
	await owner.chats.updateTask({ taskId, patch: { status: "todo" } });
	await endWith(turn, { answer: "Stopped here" });
	expect(await statusOf(taskId)).toBe("todo");
	expect(await noticesIn(dev)).toEqual([]);
});

test("a turn that fails in a task's or a trigger's thread is told, and one in a person's thread is not", async () => {
	const dev = await devOf(owner);
	const task = await taskAtWork(dev, "Book the venue");
	await endWith(task.turn, { error: "it took too long" });
	expect(await cardsBack(task.taskId)).toEqual([task.threadId]);
	const { thread } = await openThread(
		{
			groupId: dev.groupId,
			agentId: dev.agentId,
			title: "Refund for Sam",
			automationRunId: crypto.randomUUID(),
		},
		{ authorAgentId: dev.agentId, text: "Refund for Sam" },
	);
	const event = await turnIn(dev, {
		threadId: thread.id,
		startedBy: "automation",
	});
	await endWith(event, { error: "its box didn't start" });
	const plain = await threadOf(dev, "Lunch", dev.agentId);
	await endWith(await turnIn(dev, { threadId: plain.id }), {
		error: "it broke",
	});

	const [notice, ...more] = await noticesIn(dev);
	expect(more).toEqual([]);
	const lines = await noticeLines(notice);
	expect(lines).toHaveLength(2);
	expect(lines[0]).toEndWith(
		`/threads/${task.threadId}): stopped with an error and does not try again by itself: it took too long`,
	);
	expect(lines[1]).toContain(`/threads/${thread.id}): stopped with an error`);
});

test("a turn that fails in a thread the Dev started is told in the main chat", async () => {
	const dev = await devOf(owner);
	const { claims, threads } = await mainTurn(dev);
	const { thread } = await threads.start("Compare flights to Lisbon", "c1");
	const [turn] = await turnsIn(thread.id);
	if (!turn) throw new Error("the thread has no turn");
	await claimTurn(deps, turn.id);
	await endWith(turn, { error: "it took too long" });
	await finishTurn(deps, claims.turnId, { timedOut: false });
	const [notice, ...more] = await noticesIn(dev);
	expect(more).toEqual([]);
	const lines = await noticeLines(notice);
	expect(lines).toHaveLength(1);
	expect(lines[0]).toContain(`/threads/${thread.id}): stopped with an error`);
});

test("a failure is not told once its person looked at the thread, with nothing new to read there", async () => {
	const dev = await devOf(owner);
	const { threadId, turn } = await taskAtWork(dev, "Book the venue");
	const { threads } = await mainTurn(dev);
	await threads.send(threadId, "For 40 people", "c1");
	const [message] = await messagesIn(threadId);
	await endWith(turn, { error: "it took too long" });
	const { read } = await owner.chats.threads.markRead({
		threadId,
		messageId: message?.id ?? "",
	});
	expect(read).toBeNull();
	const [notice] = await noticesIn(dev);
	expect(await claimTurn(later, notice?.id ?? "")).toMatchObject({
		kind: "done",
	});
});

test("a turn that asks and puts its task back is told as its question only", async () => {
	const dev = await devOf(owner);
	const { taskId, turn } = await taskAtWork(dev, "Book the venue");
	await ask(turn, "Which venue?");
	await devTask(turn, `${taskId}/update`, { status: "todo" });
	await endWith(turn, { answer: "I need to know which venue" });
	const [notice, ...more] = await noticesIn(dev);
	expect(more).toEqual([]);
	const lines = await noticeLines(notice);
	expect(lines).toHaveLength(1);
	expect(lines[0]).toEndWith("asks Person 0: Which venue? (Joint | Mine)");
});

test("stop in a trigger's thread ends the events its turn took too, so none goes back to the queue", async () => {
	const dev = await devOf(owner);
	const { thread } = await openThread(
		{
			groupId: dev.groupId,
			agentId: dev.agentId,
			title: "Fix the deploy",
			automationRunId: crypto.randomUUID(),
		},
		{ authorAgentId: dev.agentId, text: "Fix the deploy" },
	);
	const event = { threadId: thread.id, startedBy: "automation" as const };
	const running = await turnIn(dev, event);
	const taken = { ...event, joinedTurnId: running.id };
	await turnIn(dev, taken);
	await turnIn(dev, { ...taken, status: "queued" });
	const waiting = await turnIn(dev, { ...event, status: "queued" });
	const { threads } = await mainTurn(dev);
	expect(await threads.stop(thread.id)).toMatchObject({
		runningTurns: 1,
		waitingTurns: 1,
		thread: { state: "done" },
	});
	await finishTurn(deps, running.id, { timedOut: false });
	expect(await claimTurn(deps, waiting.id)).toMatchObject({ kind: "done" });
	const statuses = (await turnsIn(thread.id)).map(({ status }) => status);
	expect(statuses).toEqual(["ended", "ended", "ended", "ended"]);
});

test("the CLI routes do the same with the turn's token, and a helper's token only reads", async () => {
	const dev = await devOf(owner);
	const { claims } = await mainTurn(dev);
	const caller =
		(token: string) =>
		(path: string, body?: unknown): Promise<Response> =>
			handleBoxRequest(
				{ keys, turns: deps },
				new Request(`http://api.test${path}`, {
					method: body === undefined ? "GET" : "POST",
					headers: { "x-dev-turn": token, "x-dev-chat": dev.groupId },
					...(body === undefined ? {} : { body: JSON.stringify(body) }),
				}),
				path.split("?")[0] ?? path,
			);
	const { token } = await signTurnToken(keys, {
		turnId: claims.turnId,
		...dev,
		now: Date.now(),
	});
	const call = caller(token);
	const started = await call("/cli/threads", { text: "Pay the rent" });
	expect(started.status).toBe(201);
	const { thread } = (await started.json()) as { thread: { id: string } };
	const short = thread.id.slice(0, 8);
	expect(
		(await call(`/cli/threads/${short}/messages`, { text: "Today" })).status,
	).toBe(201);
	expect(
		await (await call(`/cli/threads/${short}/messages?limit=1`)).json(),
	).toMatchObject({ messages: [{ text: "Today" }] });
	expect((await call("/cli/threads?status=waiting")).status).toBe(200);
	expect((await call("/cli/threads?status=asleep")).status).toBe(400);
	expect((await call(`/cli/threads/${short}/stop`, {})).status).toBe(200);

	const [parent] = await db
		.insert(chatsSessions)
		.values({ ...dev, kind: "chat" })
		.returning({ id: chatsSessions.id });
	const [session] = await db
		.insert(chatsSessions)
		.values({ ...dev, kind: "helper", parentSessionId: parent?.id })
		.returning({ id: chatsSessions.id });
	const helperId = session?.id ?? "";
	await db.insert(chatsHelpers).values({
		sessionId: helperId,
		type: "researcher",
		description: "the rent",
		runId: crypto.randomUUID(),
	});
	const helper = caller(
		(
			await signTurnToken(keys, {
				turnId: claims.turnId,
				...dev,
				helperId,
				now: Date.now(),
			})
		).token,
	);
	expect((await helper("/cli/threads")).status).toBe(200);
	expect((await helper(`/cli/threads/${short}/messages`)).status).toBe(200);
	for (const [path, body] of [
		["/cli/threads", { text: "More" }],
		[`/cli/threads/${short}/messages`, { text: "More" }],
		[`/cli/threads/${short}/stop`, {}],
	] as const) {
		const refused = await helper(path, body);
		expect(refused.status).toBe(403);
		expect(await refused.json()).toMatchObject({ code: "helper" });
	}
	const mains = await db
		.select({ id: chatsMessages.id })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.turnId, claims.turnId),
				isNull(chatsMessages.threadId),
			),
		);
	expect(mains).toEqual([]);
});
