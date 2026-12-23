import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, chatsMessages, organizations, users } =
	await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { enqueueAnswerTurn, enqueueNoticeTurn, enqueueTurn } = await import(
	"./engine"
);
const { turnRuntime } = await import("./loop-outside");

type TurnDeps = import("./engine").TurnDeps;
type QuestionRow = Parameters<typeof enqueueAnswerTurn>[1];

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();

let flagOn = true;
const startedTurns: string[] = [];
const deps = {
	turnRuns: {
		start: async (turnId: string) => {
			startedTurns.push(turnId);
			return { outcome: async () => ({ cancelled: true }) };
		},
		idleStop: async () => {},
		settled: async () => {},
		free: async () => {},
	},
	flags: { isFeatureEnabled: async () => flagOn },
} as unknown as TurnDeps;

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Loop Org", slug: `loop-org-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `loop-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Loop",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Loop",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("a retried step reads the runtime from the turn, not the flag", async () => {
	const [message] = await db
		.insert(chatsMessages)
		.values({ groupId: CHAT, authorId: OWNER, text: "hi" })
		.returning({ id: chatsMessages.id });
	if (!message) throw new Error("no message");
	flagOn = true;
	await enqueueTurn(deps, {
		agentId: DEV,
		groupId: CHAT,
		threadId: null,
		messageId: message.id,
	});
	const turnId = startedTurns.at(-1);
	if (!turnId) throw new Error("no turn");
	flagOn = false;
	expect(await turnRuntime(turnId)).toBe("function");
});

for (const [flag, runtime] of [
	[true, "function"],
	[false, "box"],
] as const) {
	test(`with the flag ${flag ? "on" : "off"} a notice turn and an answer turn run in the ${runtime === "function" ? "function" : "box"}`, async () => {
		flagOn = flag;
		await enqueueNoticeTurn(
			deps,
			{ agentId: DEV, groupId: CHAT, threadId: null, userId: OWNER },
			"Your shell job exited with code 0.",
		);
		const notice = startedTurns.at(-1);
		await enqueueAnswerTurn(
			deps,
			{
				agentId: DEV,
				groupId: CHAT,
				threadId: null,
				kind: "select",
				answer: "Friday",
				typed: false,
				answeredAt: new Date(),
				createdAt: new Date(),
			} as QuestionRow,
			{ id: OWNER, name: "Owner" },
		);
		const answer = startedTurns.at(-1);
		if (!notice || !answer || notice === answer) throw new Error("no turns");
		flagOn = !flag;
		expect(await turnRuntime(notice)).toBe(runtime);
		expect(await turnRuntime(answer)).toBe(runtime);
	});
}
