import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsJobs,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, eq } = await import("drizzle-orm");
const { backgroundHost } = await import("./background-host");
const { memoryBoxes } = await import("./scripted");
const { endHelper, messageHelper, runHelperStep, startHelper } = await import(
	"./helpers"
);

type TurnDeps = import("./engine").TurnDeps;
type HelperRun = import("./helper-flow").HelperRun;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
let now = new Date("2026-12-17T12:00:00Z");
let runs: HelperRun[] = [];
let ended: string[] = [];
let notices: string[] = [];
let parent: Parameters<typeof startHelper>[1];

const deps = {
	boxes: memoryBoxes(),
	functionTurns: {},
	turnRuns: {
		start: async (turnId: string) => {
			notices.push(turnId);
			return { outcome: async () => ({ cancelled: true as const }) };
		},
		idleStop: async () => {},
		runHelper: async (run: HelperRun) => {
			runs.push(run);
		},
		agentsEnded: async (turnId: string) => {
			ended.push(turnId);
		},
		watchJob: async () => {},
	},
	flags: { isFeatureEnabled: async () => true },
	now: () => now,
} as unknown as TurnDeps;

const jobOf = async (id: string) => {
	const [job] = await db
		.select()
		.from(chatsJobs)
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)));
	return job;
};

let calls = 0;
const startOne = (fields: { background?: boolean; name?: string } = {}) =>
	startHelper(deps, parent, {
		toolCallId: `call-${++calls}`,
		type: "researcher",
		description: "the rent",
		...(fields.name ? { name: fields.name } : {}),
		prompt: "Task: Find the rent",
		background: fields.background ?? true,
	});

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Helpers", slug: `helpers-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `helpers-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "H" });
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		ownerUserId: OWNER,
		name: "Dev",
		color: "#F2B23E",
	});
	const [session] = await db
		.insert(chatsSessions)
		.values({ agentId: DEV, groupId: GROUP })
		.returning({ id: chatsSessions.id });
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: DEV, groupId: GROUP, runtime: "function", prompt: "x" })
		.returning({ id: chatsTurns.id });
	parent = {
		agentId: DEV,
		groupId: GROUP,
		sessionId: session?.id ?? "",
		turnId: turn?.id ?? "",
		userId: OWNER,
		canBackground: true,
	};
});

beforeEach(async () => {
	await db.delete(chatsJobs).where(eq(chatsJobs.agentId, DEV));
	runs = [];
	ended = [];
	notices = [];
	now = new Date("2026-12-17T12:00:00Z");
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

const claim = (id: string) =>
	db
		.update(chatsJobs)
		.set({ claimedAt: now })
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)));

test("a stopped helper that is messaged runs once: its old run neither goes on nor closes the new run's job", async () => {
	const { id } = await startOne();
	const [old] = runs;
	if (!old) throw new Error("no run");
	await claim(id);
	const host = backgroundHost(deps, {
		agentId: DEV,
		groupId: GROUP,
		turnId: parent.turnId,
		sessionId: parent.sessionId,
	});
	expect(await host.stop(id)).toEqual({});
	expect(
		await messageHelper(deps, parent, {
			id,
			message: "Do X instead",
			background: true,
		}),
	).toBe("started");

	expect(await runHelperStep(deps, old, 1, 1)).toEqual({
		state: "superseded",
	});
	await endHelper(deps, old, { answer: "The old task's result" });
	await endHelper(deps, old, { cancelled: true });
	expect(await jobOf(id)).toMatchObject({ status: "running", result: null });
	expect(notices).toEqual([]);
});

test("a lost helper that is messaged runs once: its late run does not take the new run's job", async () => {
	const { id } = await startOne();
	const [late] = runs;
	if (!late) throw new Error("no run");
	now = new Date(now.getTime() + 3 * 60_000);
	expect(
		await messageHelper(deps, parent, {
			id,
			message: "Go on",
			background: true,
		}),
	).toBe("started");
	expect(await runHelperStep(deps, late, 0, 1)).toEqual({
		state: "superseded",
	});
	expect(await jobOf(id)).toMatchObject({ status: "running", claimedAt: null });
});
