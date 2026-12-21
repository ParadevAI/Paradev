import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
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

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const watched: string[] = [];
let sessionId = "";
let turnId = "";

const deps = {
	boxes: memoryBoxes(),
	turnRuns: {
		watchJob: async (_agentId: string, jobId: string) => {
			watched.push(jobId);
		},
	},
} as never;

const host = () =>
	backgroundHost(deps, {
		agentId: DEV,
		groupId: GROUP,
		turnId,
		sessionId,
	});

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Bg Org", slug: `bg-org-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `bg-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "Bg" });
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
	sessionId = session?.id ?? "";
	const [turn] = await db
		.insert(chatsTurns)
		.values({ agentId: DEV, groupId: GROUP, runtime: "function", prompt: "x" })
		.returning({ id: chatsTurns.id });
	turnId = turn?.id ?? "";
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("a command is recorded once with one watcher, found by id, and task_stop ends it with no notice", async () => {
	const background = host();
	const build = crypto.randomUUID();
	const record = {
		id: build,
		kind: "shell" as const,
		description: "the build",
		lifeMs: 60_000,
	};
	await background.start(record);
	await background.start(record);
	expect(watched).toEqual([build]);
	expect(await background.get(build)).toMatchObject({
		kind: "shell",
		sessionId,
		description: "the build",
		background: true,
		status: "running",
	});
	expect(await background.running("shell")).toBe(1);

	expect(await background.stop(build)).toEqual({});
	expect(await background.stop(build)).toBeUndefined();
	expect((await background.get(build))?.status).toBe("stopped");
});

test("commands started at once for one Dev stay within the limit, across its chats' sessions", async () => {
	const background = host();
	const record = (id: string) => ({
		id,
		kind: "monitor" as const,
		description: id,
		lifeMs: 60_000,
		limit: 2,
	});
	const monitors = [1, 2, 3, 4].map(() => crypto.randomUUID());
	const started = await Promise.all(
		monitors.map((id) => background.start(record(id))),
	);
	expect(started.filter(Boolean)).toHaveLength(2);
	expect(await background.running("monitor")).toBe(2);
	const kept = monitors.filter((_, i) => started[i]);
	expect(await background.start(record(kept[0] ?? ""))).toBe(true);
	const watchedMonitors = watched.filter((id) => monitors.includes(id));
	expect(watchedMonitors).toEqual(expect.arrayContaining(kept));
	expect(watchedMonitors).toHaveLength(2);
	for (const id of kept) await background.stop(id);
});

test("an agent is found by its name, listed with its type, and stopping it ends its job", async () => {
	const id = crypto.randomUUID();
	await db.insert(chatsSessions).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		parentSessionId: sessionId,
		name: "scout",
	});
	await db.insert(chatsJobs).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		sessionId,
		kind: "helper",
		description: "the rent",
		agentType: "planner",
	});
	const background = host();
	expect(await background.get("scout")).toMatchObject({
		id,
		name: "scout",
		kind: "agent",
		agentType: "planner",
		status: "running",
	});
	expect(
		(await background.inChat()).find((record) => record.id === id),
	).toMatchObject({ name: "scout", kind: "agent" });

	expect(await background.stop("scout")).toEqual({});
	const [job] = await db
		.select({ status: chatsJobs.status })
		.from(chatsJobs)
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)));
	expect(job?.status).toBe("killed");
});
