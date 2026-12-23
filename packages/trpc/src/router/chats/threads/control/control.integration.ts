import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../../test/stub";

const published: { channel: string; type: string }[] = [];
stub(await import("../../publish"), {
	publishChats: (channel: string, data: { type: string }) => {
		published.push({ channel, ...data });
	},
});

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
const { claimTurn, enqueueTurn, finishTurn, functionTurnInput } = await import(
	"../../turns/engine"
);
const { handleBoxRequest } = await import("../../turns/box-api");
const { generateBoxKeys, signTurnToken } = await import(
	"../../turns/box-tokens"
);
const { askQuestion } = await import("../../turns/questions");
const { setChatsTurnRuntime } = await import("../../turns/runtime");
const { memoryBoxes } = await import("../../turns/scripted");
const { JOIN_MS } = await import("../attention");
const { THREADS_FLAG } = await import("../flag");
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
let threadsFlag = true;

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
			flag === THREADS_FLAG ? threadsFlag : true,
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
	threadsFlag = true;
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
	threadsFlag = false;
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
	const notices = () =>
		db
			.select()
			.from(chatsTurns)
			.where(
				and(
					eq(chatsTurns.groupId, dev.groupId),
					eq(chatsTurns.startedBy, "notice"),
				),
			);
	const [notice] = await notices();
	expect(notice).toMatchObject({ status: "queued", threadId: null });

	await db
		.update(tasks)
		.set({ deletedAt: new Date() })
		.where(eq(tasks.id, taskId));
	const { threads } = await mainTurn(dev);
	expect(await threads.list({})).toMatchObject({ threads: [], total: 0 });
	expect(await code(threads.read(threadId, {}))).toBe("not_found");
	const later = {
		...deps,
		now: () => new Date(Date.now() + JOIN_MS + 1_000),
	};
	expect(await claimTurn(later, notice?.id ?? "")).toMatchObject({
		kind: "done",
	});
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
