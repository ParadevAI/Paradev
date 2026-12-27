import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsHelpers,
	chatsJobs,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { armMissedChatTasks, setChatsTurnRuntime } = await import("./runtime");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");

type TurnDeps = import("./engine").TurnDeps;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MINUTE = 60_000;
const NOW = new Date("2026-12-17T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

let idleStops: string[] = [];
let parentSessionId = "";
const logs = memorySessionLogs();
const boxes = memoryBoxes();
const deps = {
	boxes,
	turnRuns: {
		start: async () => ({
			outcome: async () => ({ cancelled: true as const }),
		}),
		wakeQueued: async () => true,
		idleStop: async (agentId: string) => {
			idleStops.push(agentId);
		},
		agentsEnded: async () => {},
	},
	functionTurns: {
		sessionLog: logs.sessionLog,
		archiveSessionLog: async () => {},
	},
	flags: { isFeatureEnabled: async () => true },
	idleTimeoutMs: MINUTE,
	now: () => NOW,
} as unknown as TurnDeps;

const notices = async () =>
	(
		await db
			.select({ prompt: chatsTurns.prompt })
			.from(chatsTurns)
			.where(eq(chatsTurns.agentId, DEV))
	).map((turn) => turn.prompt ?? "");

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Lost Org", slug: `lost-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `lost-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "Lost" });
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		ownerUserId: OWNER,
		name: "Dev",
		color: "#F2B23E",
		status: "idle",
	});
	await boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
	setChatsTurnRuntime(deps);
});

beforeEach(async () => {
	idleStops = [];
	await db.delete(chatsTurns).where(eq(chatsTurns.agentId, DEV));
	await db.delete(chatsJobs).where(eq(chatsJobs.agentId, DEV));
	await db.delete(chatsSessions).where(eq(chatsSessions.agentId, DEV));
	await db
		.update(chatsAgents)
		.set({ idleStopAt: null })
		.where(eq(chatsAgents.id, DEV));
	const [chat] = await db
		.insert(chatsSessions)
		.values({ agentId: DEV, groupId: GROUP, kind: "chat" })
		.returning({ id: chatsSessions.id });
	parentSessionId = chat?.id ?? "";
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

async function helper(startedAt: Date) {
	const id = crypto.randomUUID();
	await db.insert(chatsSessions).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		kind: "helper",
		parentSessionId,
	});
	await db.insert(chatsHelpers).values({
		sessionId: id,
		type: "researcher",
		description: "the rent",
		userId: OWNER,
		startedAt,
		claimedAt: startedAt,
		runId: crypto.randomUUID(),
	});
	return id;
}

async function job(fields: Partial<typeof chatsJobs.$inferInsert>) {
	const id = crypto.randomUUID();
	await db.insert(chatsJobs).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		kind: "shell",
		description: "the build",
		lifeMs: 30 * MINUTE,
		...fields,
	});
	return id;
}

test("the sweep ends a helper whose run died while it worked, tells the Dev, and lets the box stop", async () => {
	const dead = await helper(ago(60 * MINUTE));
	const working = await helper(ago(20 * MINUTE));

	await armMissedChatTasks();

	const rows = await db
		.select({
			id: chatsHelpers.sessionId,
			status: chatsHelpers.status,
			stopReason: chatsHelpers.stopReason,
		})
		.from(chatsHelpers)
		.innerJoin(chatsSessions, eq(chatsSessions.id, chatsHelpers.sessionId))
		.where(eq(chatsSessions.agentId, DEV));
	expect(rows.find((row) => row.id === dead)).toMatchObject({
		status: "ended",
		stopReason: "lost",
	});
	expect(rows.find((row) => row.id === working)?.status).toBe("running");
	const said = await notices();
	expect(said).toHaveLength(1);
	expect(said[0]).toContain("its run stopped");
	expect(idleStops.filter((id) => id === DEV)).toEqual([DEV]);
});

test("the sweep ends a command nobody watches any more, past its time or already ended, and tells the Dev", async () => {
	const stuck = await job({ startedAt: ago(45 * MINUTE) });
	const unheard = await job({
		startedAt: ago(45 * MINUTE),
		status: "done",
		exitCode: 0,
		endedAt: ago(20 * MINUTE),
	});
	const working = await job({ startedAt: ago(20 * MINUTE) });

	await armMissedChatTasks();

	const left = await db
		.select({ id: chatsJobs.id })
		.from(chatsJobs)
		.where(eq(chatsJobs.agentId, DEV));
	expect(left).toEqual([{ id: working }]);
	const said = await notices();
	expect(said).toHaveLength(2);
	expect(said.filter((text) => text.includes(stuck))).toHaveLength(1);
	expect(said.filter((text) => text.includes(unheard))).toHaveLength(1);
	expect(idleStops.filter((id) => id === DEV)).toEqual([DEV]);
});
