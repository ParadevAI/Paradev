import { afterAll, beforeAll, expect, test } from "bun:test";

const { db, dbWs } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, chatsTurns, organizations, users } =
	await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { endStaleTurns } = await import("./engine");

type TurnDeps = import("./engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const NOW = new Date("2026-12-18T12:00:00Z");
const started: string[] = [];
const woken: string[] = [];
let liveRuns = new Set<string>();

const deps = {
	now: () => NOW,
	turnRuns: {
		start: async (turnId: string) => {
			started.push(turnId);
			return { outcome: async () => ({ cancelled: true as const }) };
		},
		wakeQueued: async (turnId: string) => {
			woken.push(turnId);
			return liveRuns.has(turnId);
		},
	},
} as unknown as TurnDeps;

async function queuedTurn(agoMs: number) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: CHAT,
			userId: OWNER,
			prompt: "go",
			status: "queued",
			createdAt: new Date(NOW.getTime() - agoMs),
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	return turn.id;
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Stale Org", slug: `stale-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `stale-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Stale",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Stale",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	await dbWs.$client.end?.().catch(() => {});
});

test("the sweep gives a queued turn whose run is gone a new run, wakes one whose run is there, and leaves a new one alone", async () => {
	const orphan = await queuedTurn(5 * 60_000);
	const waiting = await queuedTurn(5 * 60_000);
	const fresh = await queuedTurn(5_000);
	liveRuns = new Set([waiting]);

	await endStaleTurns(deps, DEV);

	expect(woken.sort()).toEqual([orphan, waiting].sort());
	expect(started).toEqual([orphan]);
	const [row] = await db
		.select({ status: chatsTurns.status })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, fresh));
	expect(row?.status).toBe("queued");
});
