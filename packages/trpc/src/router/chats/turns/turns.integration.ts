import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const published: { type: string; status?: string; endsTurn?: boolean }[] = [];
/** Why each turn ended, by its `turn.ended`. */
const endings = new Map<string, string | undefined>();
stub(await import("../publish"), {
	publishChats: (
		_channel: string,
		data: {
			type: string;
			status?: string;
			endsTurn?: boolean;
			turnId?: string;
			reason?: string;
		},
	) => {
		if (data.type === "turn.ended" && data.turnId)
			endings.set(data.turnId, data.reason);
		published.push({
			type: data.type,
			...(data.status ? { status: data.status } : {}),
			...(data.endsTurn ? { endsTurn: true } : {}),
		});
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsAgents,
	chatsMessages,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { mentionToken } = await import("@superset/chats-core");
const { asc, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { postEventMessage } = await import("../eventMessages");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { finishTurn, postDevMessage, settleTurn, stopIfIdle } = await import(
	"./engine"
);
const { inlineTurnRuns } = await import("./inline-runs");
const { setChatsTurnRuntime } = await import("./runtime");
const { memoryBoxes } = await import("./scripted");
const { generateBoxKeys } = await import("./box-tokens");
const { stepChatActions } = await import("./chat-actions");
const { askQuestion, askSchema } = await import("./questions");
const keys = generateBoxKeys();

type TurnDeps = import("./engine").TurnDeps;
type TurnStart = import("./boxes").TurnStart;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER];
const suffix = Date.now();
const COLOR = "#F2B23E";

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

/** Turns handed to the runner, to be answered by the test. */
const started: TurnStart[] = [];
let arrivals: { count: number; arrived: () => void }[] = [];
const cancelled: string[] = [];
let runs: ReturnType<typeof inlineTurnRuns>;
let deps: TurnDeps;

const reply = async (turn: TurnStart, text: string) => {
	await postDevMessage(turn, { text, endsTurn: true });
	await settleTurn(deps, turn, { answer: "" });
};

function startTurn(turn: TurnStart) {
	started.push(turn);
	arrivals = arrivals.filter((waiter) => {
		if (started.length < waiter.count) return true;
		waiter.arrived();
		return false;
	});
}

/** The turn the runner was handed as its `count`th, once it has been. */
async function startedTurn(count: number): Promise<TurnStart> {
	if (started.length < count)
		await new Promise<void>((arrived) => arrivals.push({ count, arrived }));
	const turn = started[count - 1];
	if (!turn) throw new Error(`turn ${count} never reached the runner`);
	return turn;
}

/** The texts in a group, oldest first, with who wrote each. */
async function thread(groupId: string) {
	const rows = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId))
		.orderBy(asc(chatsMessages.createdAt));
	return rows.map(
		(row) =>
			`${row.authorAgentId ? "dev" : row.authorId ? "person" : "note"}: ${row.text}`,
	);
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Turns Org", slug: `turns-org-${suffix}` });
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `turns-${index}-${suffix}@example.com`,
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
	started.length = 0;
	arrivals = [];
	cancelled.length = 0;
	published.length = 0;
	endings.clear();
	runs = inlineTurnRuns(() => deps);
	deps = {
		boxes: memoryBoxes(),
		runner: {
			start: async (_box, turn) => {
				startTurn(turn);
			},
			cancel: async (_box, { sessionId }) => {
				cancelled.push(sessionId);
			},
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
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

test("a 1:1's Dev answers every message, and the chat hears each step", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Notes",
		color: COLOR,
		description: "Writes notes",
	});
	published.length = 0;
	await owner.chats.sendMessage({ groupId: group.id, text: "hello" });
	const turn = await startedTurn(1);
	expect(turn.text.split("\n").at(-1)).toBe("hello");
	expect(turn.checkReply).toBe(true);
	expect(turn.ownerOneToOne).toBe(true);
	await reply(turn, "hi there");
	await runs.idle();
	expect(await thread(group.id)).toEqual(["person: hello", "dev: hi there"]);
	expect(endings.get(turn.turnId)).toBe("done");
	expect(published).toEqual([
		{ type: "message.created" },
		{ type: "dev.status", status: "waking" },
		{ type: "dev.status", status: "running" },
		{ type: "turn.started" },
		{ type: "chat.read" },
		{ type: "message.created", endsTurn: true },
		{ type: "dev.status", status: "idle" },
		{ type: "turn.ended" },
	]);
});

test("in a group a mention of its own Dev, or a follow-up to its reply, wakes it", async () => {
	const created = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Launch",
	});
	const groupId = created.group.id;
	await owner.chats.addMember({ groupId, userId: MEMBER });
	await owner.chats.sendMessage({ groupId, text: "morning all" });
	await runs.idle();
	expect(started).toEqual([]);

	await owner.chats.sendMessage({
		groupId,
		text: `${mentionToken({ kind: "dev", id: created.dev.id })} what is left`,
	});
	const turn = await startedTurn(1);
	expect(turn.agentId).toBe(created.dev.id);
	expect(turn.ownerOneToOne).toBe(false);
	await reply(turn, "two things");
	await runs.idle();

	await member.chats.sendMessage({ groupId, text: "which two" });
	const followUp = await startedTurn(2);
	expect(followUp.agentId).toBe(created.dev.id);
	expect(followUp.checkReply).toBe(false);
	await reply(followUp, "these");
	await runs.idle();
});

test("a member wakes their own Dev in a group by mentioning it; nobody else can", async () => {
	const created = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Launch",
	});
	const groupId = created.group.id;
	await owner.chats.addMember({ groupId, userId: MEMBER });
	const mine = await member.chats.createDev({
		organizationId: ORG,
		name: "Helper",
		color: COLOR,
		description: "Helps",
	});
	await member.chats.addDevToGroup({ groupId, devId: mine.dev.id });

	await owner.chats.sendMessage({
		groupId,
		text: `${mentionToken({ kind: "dev", id: mine.dev.id })} can you help`,
	});
	await runs.idle();
	expect(started).toEqual([]);

	await member.chats.sendMessage({
		groupId,
		text: `${mentionToken({ kind: "dev", id: mine.dev.id })} can you help`,
	});
	const own = await startedTurn(1);
	expect(own.agentId).toBe(mine.dev.id);
	expect(own.ownerOneToOne).toBe(false);
	await reply(own, "yes");
	await runs.idle();
});

test("a group's Dev speaks up unasked when the check picks it, once per cooldown", async () => {
	const created = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Support",
	});
	const groupId = created.group.id;
	const asked: string[] = [];
	deps.speakUp = async (input) => {
		asked.push(input.text);
		return created.dev.id;
	};
	await owner.chats.sendMessage({ groupId, text: "how do I reset it" });
	const turn = await startedTurn(1);
	expect(turn.agentId).toBe(created.dev.id);
	expect(turn.text).toContain("picked as the Dev best placed to answer");
	await settleTurn(deps, turn, { answer: "" });
	await runs.idle();

	await owner.chats.sendMessage({ groupId, text: "and after that" });
	await new Promise((resolve) => setTimeout(resolve, 300));
	await runs.idle();
	expect(asked).toEqual(["how do I reset it"]);
	expect(started.length).toBe(1);
});

test("a newer message replaces the turn for the one before it", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Busy",
		color: COLOR,
		description: "Takes a while",
	});
	await owner.chats.sendMessage({ groupId: group.id, text: "first" });
	const first = await startedTurn(1);
	await owner.chats.sendMessage({ groupId: group.id, text: "second" });
	const second = await startedTurn(2);
	expect(cancelled).toEqual([group.id]);
	expect(second.text).toContain("were cut off by newer ones");
	expect(second.text).toContain("- Person 0: first");
	expect(await postDevMessage(first, { text: "late", endsTurn: true })).toBe(
		false,
	);
	await reply(second, "answering both");
	await runs.idle();
	expect(endings.get(first.turnId)).toBe("replaced");
	expect(await thread(group.id)).toEqual([
		"person: first",
		"person: second",
		"dev: answering both",
	]);
});

test("an event that comes in between two messages is no reply to the first", async () => {
	const { dev, group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Watcher",
		color: COLOR,
		description: "Watches deploys",
	});
	await owner.chats.sendMessage({ groupId: group.id, text: "first" });
	await startedTurn(1);
	const event = await postEventMessage({
		runId: crypto.randomUUID(),
		agentId: dev.id,
		groupId: group.id,
		event: {
			automationId: crypto.randomUUID(),
			automationName: "Deploys",
			source: "github",
			title: "The deploy failed",
			url: null,
			at: new Date().toISOString(),
		},
	});
	expect(event?.threadId).toBeNull();
	await owner.chats.sendMessage({ groupId: group.id, text: "second" });
	const second = await startedTurn(2);
	expect(second.text).toContain("- Person 0: first");
	await reply(second, "answering both");
	await runs.idle();
});

test("a replaced turn that still runs can't post a question", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Late",
		color: COLOR,
		description: "Asks too late",
	});
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			status: "running",
			superseded: true,
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	const claims = {
		agentId: dev.id,
		groupId: group.id,
		threadId: null,
		userId: OWNER,
		turnId: turn?.id ?? "",
	};
	await expect(
		askQuestion(claims, askSchema.parse({ kind: "confirm", title: "Go on?" })),
	).rejects.toThrow("This turn can't ask the chat");
	expect(await thread(group.id)).toEqual([]);
});

test("a note each step of a turn repeats, as for an app that didn't open, is in the chat once", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Noted",
		color: COLOR,
		description: "Has a broken app",
	});
	const claims = {
		agentId: dev.id,
		groupId: group.id,
		threadId: null,
		userId: OWNER,
		turnId: crypto.randomUUID(),
	};
	for (const app of ["Linear", "Linear", "Github"])
		await stepChatActions(claims).questions.notify(
			`${app} couldn't be opened.`,
		);
	expect(await thread(group.id)).toEqual([
		"note: Noted says: Linear couldn't be opened.",
		"note: Noted says: Github couldn't be opened.",
	]);
});

test("an edit of a message whose turn runs restarts the turn on the edited text", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Edited",
		color: COLOR,
		description: "Reads edits",
	});
	const { message } = await owner.chats.sendMessage({
		groupId: group.id,
		text: "book the 9am",
	});
	const first = await startedTurn(1);
	await owner.chats.editMessage({
		messageId: message.id,
		text: "book the 10am",
	});
	const second = await startedTurn(2);
	expect(cancelled).toEqual([group.id]);
	expect(second.text.split("\n").at(-1)).toBe("book the 10am");
	expect(second.text).not.toContain("cut off");
	expect(
		await postDevMessage(first, { text: "9am booked", endsTurn: true }),
	).toBe(false);
	await reply(second, "10am booked");
	await runs.idle();
	expect(await thread(group.id)).toEqual([
		"person: book the 10am",
		"dev: 10am booked",
	]);
});

test("a delete of a message whose turn runs ends the turn with no reply", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Deleted",
		color: COLOR,
		description: "Stops",
	});
	const { message } = await owner.chats.sendMessage({
		groupId: group.id,
		text: "never mind this",
	});
	const turn = await startedTurn(1);
	await owner.chats.deleteMessage({ messageId: message.id });
	await runs.idle();
	expect(cancelled).toEqual([group.id]);
	expect(await postDevMessage(turn, { text: "on it", endsTurn: true })).toBe(
		false,
	);
	const [row] = await db
		.select({ status: chatsTurns.status, error: chatsTurns.error })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turn.turnId));
	expect(row).toEqual({ status: "ended", error: null });
	expect(endings.get(turn.turnId)).toBe("deleted");
	expect(await thread(group.id)).toEqual([]);
	expect(started).toHaveLength(1);
});

test("a first message while the hello runs replaces the hello, so the person gets one answer", async () => {
	deps.greets = true;
	try {
		const { group } = await owner.chats.createDev({
			organizationId: ORG,
			name: "Eager",
			color: COLOR,
			description: "Says hello",
		});
		const hello = await startedTurn(1);
		expect(hello.text).toContain("just made you");
		await owner.chats.sendMessage({ groupId: group.id, text: "book a room" });
		const answer = await startedTurn(2);
		expect(cancelled).toEqual([group.id]);
		expect(answer.text.split("\n").at(-1)).toBe("book a room");
		const turns = await db
			.select({ id: chatsTurns.id, startedBy: chatsTurns.startedBy })
			.from(chatsTurns)
			.where(eq(chatsTurns.groupId, group.id));
		expect(new Map(turns.map((turn) => [turn.id, turn.startedBy]))).toEqual(
			new Map([
				[hello.turnId, "hello"],
				[answer.turnId, "message"],
			]),
		);
		expect(
			await postDevMessage(hello, { text: "Hi! Booking it.", endsTurn: true }),
		).toBe(false);
		await reply(answer, "Booked.");
		await runs.idle();
		expect(await thread(group.id)).toEqual([
			"person: book a room",
			"dev: Booked.",
		]);
	} finally {
		deps.greets = false;
	}
});

test("two runs of one step that post the same tool call post it once", async () => {
	const { group } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Twice",
		color: COLOR,
		description: "Retried",
	});
	await owner.chats.sendMessage({ groupId: group.id, text: "once please" });
	const turn = await startedTurn(1);
	const post = () =>
		postDevMessage(turn, {
			text: "only once",
			endsTurn: true,
			toolCallId: "call-1",
		});
	expect(await Promise.all([post(), post()])).toEqual([true, true]);
	expect(await thread(group.id)).toEqual([
		"person: once please",
		"dev: only once",
	]);
	await settleTurn(deps, turn, { answer: "" });
	await runs.idle();
});

test("a retried finish of a turn its first attempt ended still frees the Dev and leaves the note", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Retried",
		color: COLOR,
		description: "Ends twice",
	});
	await db
		.update(chatsAgents)
		.set({ status: "running" })
		.where(eq(chatsAgents.id, dev.id));
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			status: "ended",
			error: "it broke",
			startedAt: new Date(),
			endedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	await finishTurn(deps, turn.id, { timedOut: false, retried: true });
	const [agent] = await db
		.select({ status: chatsAgents.status })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, dev.id));
	expect(agent?.status).toBe("stopped");
	expect(await thread(group.id)).toEqual([
		"note: Retried couldn't reply: it broke",
	]);
	expect(published).toContainEqual({ type: "turn.ended" });
});

test("a finish retried after it left its note leaves one note", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Twice",
		color: COLOR,
		description: "Finishes twice",
	});
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			status: "running",
			startedAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	await finishTurn(deps, turn.id, { timedOut: false, error: "it broke" });
	await finishTurn(deps, turn.id, {
		timedOut: false,
		error: "it broke",
		retried: true,
	});
	expect(await thread(group.id)).toEqual([
		"note: Twice couldn't reply: it broke",
	]);
});

test("a turn that failed after it posted its reply keeps the error and leaves no note", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Replied",
		color: COLOR,
		description: "Replied, then hit the limit",
	});
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			status: "running",
			runtime: "function",
			error: "Today's usage limit for Devs is reached.",
			startedAt: new Date(),
			settledAt: new Date(),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	await finishTurn(deps, turn.id, {
		timedOut: false,
		logged: true,
		replied: true,
	});
	const [row] = await db
		.select({ status: chatsTurns.status, error: chatsTurns.error })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turn.id));
	expect(row).toEqual({
		status: "ended",
		error: "Today's usage limit for Devs is reached.",
	});
	expect(await thread(group.id)).toEqual([]);
});

test("the idle stop ends turns whose run was lost, and frees their Dev", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Lost",
		color: COLOR,
		description: "Lost its run",
	});
	await db
		.update(chatsAgents)
		.set({ status: "running" })
		.where(eq(chatsAgents.id, dev.id));
	const longAgo = new Date(Date.now() - 2 * 3_600_000);
	const turns = await db
		.insert(chatsTurns)
		.values([
			{
				agentId: dev.id,
				groupId: group.id,
				status: "running" as const,
				startedAt: longAgo,
				createdAt: longAgo,
			},
			{
				agentId: dev.id,
				groupId: group.id,
				status: "queued" as const,
				createdAt: longAgo,
			},
		])
		.returning({ id: chatsTurns.id });
	await stopIfIdle(deps, dev.id);
	const after = await db
		.select({ status: chatsTurns.status, error: chatsTurns.error })
		.from(chatsTurns)
		.where(
			inArray(
				chatsTurns.id,
				turns.map((turn) => turn.id),
			),
		);
	expect(after).toEqual([
		{ status: "ended", error: "its run stopped" },
		{ status: "ended", error: "its run stopped" },
	]);
	const [agent] = await db
		.select({ status: chatsAgents.status })
		.from(chatsAgents)
		.where(eq(chatsAgents.id, dev.id));
	expect(agent?.status).toBe("stopped");
});

test("a turn that fails leaves a note saying why", async () => {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Flaky",
		color: COLOR,
		description: "Breaks",
	});
	await owner.chats.sendMessage({ groupId: group.id, text: "anyone" });
	const turn = await startedTurn(1);
	await settleTurn(deps, turn, { error: "the model refused" });
	await runs.idle();
	expect(endings.get(turn.turnId)).toBe("failed");
	expect(await thread(group.id)).toEqual([
		"person: anyone",
		"note: Flaky couldn't reply: the model refused",
	]);
	const after = await owner.chats.bootstrap({ organizationId: ORG });
	expect(after.devs.find((d) => d.id === dev.id)?.status).toBe("idle");
});

test("a new Dev opens its 1:1 by asking what it is for", async () => {
	deps.greets = true;
	try {
		const { group } = await owner.chats.createDev({
			organizationId: ORG,
			name: "Scribe",
			color: COLOR,
			description: "Keeps the minutes",
		});
		const turn = await startedTurn(1);
		expect(turn.text).toContain("just made you");
		expect(turn.text).toContain("Scribe: Keeps the minutes");
		expect(turn.ownerOneToOne).toBe(true);
		await reply(turn, "Hi! What should I keep minutes of?");
		await runs.idle();
		expect(await thread(group.id)).toEqual([
			"dev: Hi! What should I keep minutes of?",
		]);
	} finally {
		deps.greets = false;
	}
});

test("a Dev added to a group from the directory says hello there, in a turn started by being added", async () => {
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Reading club",
	});
	await owner.chats.installListing({
		organizationId: ORG,
		slug: "researcher",
		target: { kind: "group", groupId: group.id },
	});
	const turn = await startedTurn(1);
	expect(turn.text).toContain("Added to the group");
	const [row] = await db
		.select({ startedBy: chatsTurns.startedBy })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turn.turnId));
	expect(row?.startedBy).toBe("added");
});
