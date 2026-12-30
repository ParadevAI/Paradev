import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

type Event = { type: string } & Record<string, unknown>;
const published: { channel: string; event: Event }[] = [];
let failsOn: string | null = null;
stub(await import("../publish"), {
	publishChats: (channel: string, event: Event) => {
		if (event.type === failsOn) throw new Error("realtime is down");
		published.push({ channel, event });
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsMessages,
	chatsQuestions,
	chatsThreads,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { mentionToken } = await import("@superset/chats-core");
const { chatsGroupChannel, chatsUserChannel } = await import(
	"@superset/shared/chats-realtime"
);
const { and, asc, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { claimTurn } = await import("../turns/engine");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { memorySessionLogs } = await import("../turns/session-logs");
const { openSession } = await import("../turns/sessions");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { currentThreads } = await import("./threads");

type TurnDeps = import("../turns/engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER, OUTSIDER];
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
	).chats;
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);
const outsider = callerFor(OUTSIDER);

const { LOOP_OUTSIDE_FLAG } = await import("../turns/loop-outside");
let runsOutside = true;
const deps = {
	boxes: memoryBoxes(),
	functionTurns: memorySessionLogs(),
	turnRuns: {
		start: async () => ({ outcome: async () => ({}) }),
		settled: async () => {},
		free: async () => {},
	},
	flags: {
		isFeatureEnabled: async (flag: string) =>
			flag === LOOP_OUTSIDE_FLAG ? runsOutside : true,
	},
} as unknown as TurnDeps;

const code = (call: Promise<unknown>) =>
	call.then(
		() => "OK",
		(error: { code?: string }) => error.code,
	);

async function oneToOne() {
	const { group, dev } = await owner.createDev({
		organizationId: ORG,
		name: "Notes",
		color: "#F2B23E",
		description: "Writes notes",
	});
	published.length = 0;
	return { groupId: group.id, devId: dev.id };
}

async function sharedGroup() {
	const { group, dev } = await owner.createGroup({
		organizationId: ORG,
		title: "Launch",
	});
	await owner.addMember({ groupId: group.id, userId: MEMBER });
	published.length = 0;
	return { groupId: group.id, devId: dev.id };
}

const start = (groupId: string, text: string, by = owner) =>
	by.threads.start({ groupId, text, clientId: crypto.randomUUID() });

const turnsIn = (threadId: string) =>
	db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.threadId, threadId))
		.orderBy(asc(chatsTurns.createdAt));

const devSays = async (groupId: string, threadId: string, devId: string) => {
	const [message] = await db
		.insert(chatsMessages)
		.values({ groupId, threadId, authorAgentId: devId, text: "Done." })
		.returning();
	if (!message) throw new Error("no message");
	return message;
};

const followsTold = (userId: string) =>
	published.flatMap(({ channel, event }) =>
		channel === chatsUserChannel(userId) && event.type === "thread.followed"
			? [event.read]
			: [],
	);

const bootstrap = (by = owner) => by.bootstrap({ organizationId: ORG });

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Threads Org", slug: `threads-org-${suffix}` });
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `threads-${index}-${suffix}@example.com`,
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
	runsOutside = true;
	failsOn = null;
	setChatsTurnRuntime(deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

test("two starts at once with one clientId make one thread, whose first message comes with it", async () => {
	const { groupId, devId } = await oneToOne();
	const input = { groupId, text: "Plan the offsite\nin May", clientId: "c-1" };
	const [first, second] = await Promise.all([
		owner.threads.start(input),
		owner.threads.start(input),
	]);
	expect(second.thread.id).toBe(first.thread.id);
	expect(first.thread).toMatchObject({
		title: "Plan the offsite",
		devId,
		createdBy: OWNER,
		followed: true,
		unread: 0,
	});
	expect(await turnsIn(first.thread.id)).toMatchObject([
		{ agentId: devId, runtime: "function", messageId: first.message.id },
	]);
	const created = published.filter(
		({ event }) => event.type === "thread.created",
	);
	expect(created).toMatchObject([
		{
			channel: chatsGroupChannel(groupId),
			event: {
				thread: { id: first.thread.id, followed: false },
				message: { id: first.message.id, threadId: first.thread.id },
			},
		},
	]);
});

test("what is said in a thread stays out of the main conversation", async () => {
	const { groupId, devId } = await oneToOne();
	const main = await owner.sendMessage({ groupId, text: "main" });
	const { thread, message } = await start(groupId, "aside");
	const said = await devSays(groupId, thread.id, devId);
	await db
		.update(chatsTurns)
		.set({ status: "running", startedAt: new Date() })
		.where(eq(chatsTurns.threadId, thread.id));

	const loaded = await bootstrap();
	expect(
		loaded.messages.filter((entry) => entry.groupId === groupId),
	).toMatchObject([{ id: main.message.id }]);
	expect(loaded.unread?.[groupId]).toBe(0);
	expect(
		loaded.runningTurns?.filter((turn) => turn.groupId === groupId),
	).toEqual([]);
	expect((await owner.olderMessages({ groupId })).messages).toMatchObject([
		{ id: main.message.id },
	]);
	expect(await code(owner.markRead({ groupId, messageId: said.id }))).toBe(
		"NOT_FOUND",
	);

	const inThread = await owner.threads.messages({ threadId: thread.id });
	expect(inThread.messages.map((entry) => entry.id)).toEqual([
		message.id,
		said.id,
	]);
	expect(inThread.hasOlder).toBe(false);
});

test("events of a thread reach the chat inside a thread.event only", async () => {
	const { groupId } = await oneToOne();
	const { thread } = await start(groupId, "aside");
	published.length = 0;
	const { message } = await owner.sendMessage({
		groupId,
		threadId: thread.id,
		text: "one more thing",
	});
	await owner.reportTyping({ groupId, threadId: thread.id, typing: true });
	await owner.editMessage({ messageId: message.id, text: "one last thing" });
	await owner.deleteMessage({ messageId: message.id });
	const toChat = published.filter(
		({ channel }) => channel === chatsGroupChannel(groupId),
	);
	expect(new Set(toChat.map(({ event }) => event.type))).toEqual(
		new Set(["thread.event"]),
	);
	expect(
		new Set(toChat.map(({ event }) => (event.event as Event).type)),
	).toEqual(
		new Set([
			"message.created",
			"turn.queued",
			"typing",
			"message.updated",
			"message.deleted",
		]),
	);
});

test("a newer message replaces the Dev's turn in its own thread only", async () => {
	const { groupId } = await oneToOne();
	await owner.sendMessage({ groupId, text: "main" });
	const one = await start(groupId, "one");
	const two = await start(groupId, "two");
	await owner.sendMessage({ groupId, threadId: one.thread.id, text: "again" });
	expect((await turnsIn(one.thread.id)).map((turn) => turn.superseded)).toEqual(
		[true, false],
	);
	expect((await turnsIn(two.thread.id)).map((turn) => turn.superseded)).toEqual(
		[false],
	);
	const inMain = await db
		.select({ superseded: chatsTurns.superseded })
		.from(chatsTurns)
		.where(
			and(eq(chatsTurns.groupId, groupId), eq(chatsTurns.startedBy, "message")),
		);
	expect(inMain.filter((turn) => turn.superseded)).toHaveLength(1);
});

test("a waiting turn that is replaced ends for the apps too", async () => {
	const { groupId } = await oneToOne();
	const { thread } = await start(groupId, "one");
	await owner.sendMessage({ groupId, threadId: thread.id, text: "again" });
	const [replaced] = await turnsIn(thread.id);
	published.length = 0;
	await claimTurn(deps, replaced?.id ?? "");
	expect(published.map(({ event }) => event.event)).toContainEqual(
		expect.objectContaining({
			type: "turn.ended",
			turnId: replaced?.id,
			reason: "replaced",
		}),
	);
});

test("a Dev works in five threads at once, and a person's message goes before an event", async () => {
	const { groupId, devId } = await oneToOne();
	const claim = async (threadId: string) => {
		const [turn] = await turnsIn(threadId);
		return (await claimTurn(deps, turn?.id ?? "")).kind;
	};
	const threads: string[] = [];
	for (let count = 0; count < 7; count++)
		threads.push((await start(groupId, `thread ${count}`)).thread.id);
	const [event = "", person = ""] = threads.slice(5);
	await db
		.update(chatsTurns)
		.set({ startedBy: "notice", prompt: "A check failed" })
		.where(eq(chatsTurns.threadId, event));
	for (const id of threads.slice(0, 5)) expect(await claim(id)).toBe("run");
	expect(await claim(person)).toBe("wait");

	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(eq(chatsTurns.threadId, threads[0] ?? ""));
	expect(await claim(event)).toBe("wait");
	expect(await claim(person)).toBe("run");
	expect((await openSession(devId, { groupId, threadId: person })).id).not.toBe(
		(await openSession(devId, { groupId, threadId: event })).id,
	);
});

test("in a group every member sees a thread, and a Dev answers there when mentioned", async () => {
	const { groupId, devId } = await sharedGroup();
	const { thread } = await start(groupId, "who has the keys?");
	expect(thread.devId).toBeNull();
	expect(await turnsIn(thread.id)).toEqual([]);
	expect(
		(await member.threads.list({ groupId })).threads.map((row) => row.id),
	).toEqual([thread.id]);
	await member.sendMessage({
		groupId,
		threadId: thread.id,
		text: `${mentionToken({ kind: "dev", id: devId })} do you know`,
	});
	expect(await turnsIn(thread.id)).toMatchObject([{ agentId: devId }]);
});

test("someone outside the chat cannot tell a thread exists, nor write to it through a chat of theirs", async () => {
	const { groupId } = await sharedGroup();
	const { thread, message } = await start(groupId, "private");
	const { group: theirs } = await outsider.createGroup({
		organizationId: ORG,
		title: "Other",
	});
	for (const call of [
		() => outsider.threads.get({ threadId: thread.id }),
		() => outsider.threads.list({ groupId }),
		() => outsider.threads.messages({ threadId: thread.id }),
		() =>
			outsider.threads.markRead({ threadId: thread.id, messageId: message.id }),
		() => start(groupId, "hi", outsider),
		() =>
			outsider.sendMessage({
				groupId: theirs.id,
				threadId: thread.id,
				text: "hi",
			}),
		() =>
			outsider.reportTyping({
				groupId: theirs.id,
				threadId: thread.id,
				typing: true,
			}),
	])
		expect(await code(call())).toBe("NOT_FOUND");
});

test("a thread counts as unread for those who read or wrote in it before", async () => {
	const { groupId, devId } = await sharedGroup();
	const { thread } = await start(groupId, "status?");
	const said = await devSays(groupId, thread.id, devId);
	await db
		.insert(chatsMessages)
		.values({ groupId, threadId: thread.id, text: "A note of no author" });
	const seenBy = (by: typeof owner) => by.threads.get({ threadId: thread.id });
	expect(await seenBy(owner)).toMatchObject({ followed: true, unread: 1 });
	expect(await seenBy(member)).toMatchObject({ followed: false, unread: 0 });

	published.length = 0;
	const read = () =>
		owner.threads.markRead({ threadId: thread.id, messageId: said.id });
	expect((await read()).read).toMatchObject({
		groupId,
		threadId: thread.id,
		messageId: said.id,
	});
	expect((await read()).read).toBeNull();
	expect(published).toMatchObject([
		{ channel: chatsUserChannel(OWNER), event: { type: "thread.read" } },
	]);
	expect((await seenBy(owner)).unread).toBe(0);
});

test("whom a message mentions follows the thread from that message on", async () => {
	const { groupId, devId } = await sharedGroup();
	const { thread } = await start(groupId, "status?");
	const seenBy = (by: typeof owner) => by.threads.get({ threadId: thread.id });
	await owner.sendMessage({
		groupId,
		threadId: thread.id,
		text: `<@user:${MEMBER}> and <@user:${OUTSIDER}>, look at this`,
	});
	const mentioned = { followed: true, unread: 1, mentions: 1 };
	expect(await seenBy(member)).toMatchObject(mentioned);
	expect(await seenBy(owner)).toMatchObject({ unread: 0, mentions: 0 });
	await devSays(groupId, thread.id, devId);
	expect(await seenBy(member)).toMatchObject({ ...mentioned, unread: 2 });

	const { threadId, messageId } = followsTold(MEMBER)[0] ?? {};
	expect(threadId).toBe(thread.id);
	expect(messageId).toBeString();
	expect(followsTold(OUTSIDER)).toEqual([]);
});

test("a member who left and is added again does not follow the old threads", async () => {
	const { groupId } = await sharedGroup();
	const person = { groupId, userId: MEMBER };
	await start(groupId, "Mine", member);
	await owner.removeMember(person);
	await owner.addMember(person);
	const { threads } = await member.threads.list({ groupId });
	expect(threads).toMatchObject([{ followed: false, unread: 0 }]);
});

test("a chat's threads come in pages, the one used last first", async () => {
	const { groupId } = await oneToOne();
	const ids: string[] = [];
	for (const text of ["one", "two", "three"])
		ids.push((await start(groupId, text)).thread.id);
	const [one = "", two = "", three = ""] = ids;
	await owner.sendMessage({ groupId, threadId: one, text: "back to this" });
	const first = await owner.threads.list({ groupId, limit: 2 });
	expect(first.threads.map((thread) => thread.id)).toEqual([one, three]);
	expect(first.hasMore).toBe(true);
	const last = first.threads[1];
	const rest = await owner.threads.list({
		groupId,
		limit: 2,
		before: { at: new Date(last?.lastActiveAt ?? 0), id: last?.id ?? "" },
	});
	expect(rest.threads.map((thread) => thread.id)).toEqual([two]);
	expect(rest.hasMore).toBe(false);
});

test("the apps start with an old thread too while a question is open in it", async () => {
	const { groupId, devId } = await oneToOne();
	const old = await start(groupId, "old");
	const between = await start(groupId, "between");
	const recent = await start(groupId, "recent");
	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(eq(chatsTurns.groupId, groupId));
	await db.insert(chatsQuestions).values({
		groupId,
		threadId: old.thread.id,
		agentId: devId,
		kind: "confirm",
		title: "Go on?",
		expiresAt: new Date(Date.now() + 60_000),
	});
	const ids = (await currentThreads([groupId], 1)).map((thread) => thread.id);
	expect(ids).toEqual([recent.thread.id, old.thread.id]);
	expect(ids).not.toContain(between.thread.id);
	expect(
		(await bootstrap()).threads?.find((thread) => thread.id === old.thread.id)
			?.questions,
	).toHaveLength(1);
});

test("a turn that waited long and runs now still shows as running", async () => {
	const { groupId } = await oneToOne();
	const { thread } = await start(groupId, "status?");
	const minutesAgo = (minutes: number) =>
		new Date(Date.now() - minutes * 60_000);
	await db
		.update(chatsTurns)
		.set({
			status: "running",
			createdAt: minutesAgo(50),
			startedAt: minutesAgo(21),
		})
		.where(eq(chatsTurns.threadId, thread.id));
	const { turns } = await owner.threads.get({ threadId: thread.id });
	expect(turns).toMatchObject([{ status: "running" }]);
});

test("with the flag off no thread starts and the apps are given none", async () => {
	const { groupId } = await oneToOne();
	runsOutside = false;
	expect(await code(start(groupId, "hi"))).toBe("BAD_REQUEST");
	expect(await bootstrap()).not.toHaveProperty("threads");
	expect(
		await db
			.select({ id: chatsThreads.id })
			.from(chatsThreads)
			.where(eq(chatsThreads.groupId, groupId)),
	).toEqual([]);
});

test("starting a thread tells the writer's other devices that they have read it", async () => {
	const { groupId } = await oneToOne();
	const { thread, message } = await start(groupId, "aside");
	expect(
		published.filter(({ event }) => event.type === "thread.read"),
	).toMatchObject([
		{
			channel: chatsUserChannel(OWNER),
			event: { read: { threadId: thread.id, messageId: message.id } },
		},
	]);
});

test("a message in a thread wakes the Dev also when it could not be counted as read", async () => {
	const { groupId, devId } = await oneToOne();
	const { thread } = await start(groupId, "aside");
	failsOn = "thread.read";
	const { message } = await owner.sendMessage({
		groupId,
		threadId: thread.id,
		text: "and one more thing",
	});
	expect((await turnsIn(thread.id)).at(-1)).toMatchObject({
		agentId: devId,
		messageId: message.id,
	});
});

test("a thread's title follows its first message when that is edited or deleted", async () => {
	const { groupId } = await oneToOne();
	const { thread, message } = await start(groupId, "The code is 1234");
	const next = await owner.sendMessage({
		groupId,
		threadId: thread.id,
		text: "Rotate it",
	});
	const title = async () =>
		(await owner.threads.get({ threadId: thread.id })).title;
	const edit = (messageId: string, text: string) =>
		owner.editMessage({ messageId, text });

	await edit(message.id, "The code is secret");
	expect(await title()).toBe("The code is secret");
	await edit(next.message.id, "Rotate the code");
	expect(await title()).toBe("The code is secret");
	await owner.deleteMessage({ messageId: message.id });
	expect(await title()).toBe("Rotate the code");
	await owner.deleteMessage({ messageId: next.message.id });
	expect(await title()).toBe("");
	expect(
		published
			.filter(({ event }) => event.type === "thread.renamed")
			.map(({ event }) => event.title),
	).toEqual(["The code is secret", "Rotate the code", ""]);
});
