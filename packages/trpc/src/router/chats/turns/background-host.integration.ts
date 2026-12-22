import { afterAll, beforeAll, expect, test } from "bun:test";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsHelpers,
	chatsSessions,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { backgroundHost } = await import("./background-host");
const { helperTasks, withHelpers } = await import("./helper-tasks");
const { memoryBoxes } = await import("./scripted");

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const watched: string[] = [];
let sessionId = "";
let turnId = "";
let failWatch = false;

const deps = {
	boxes: memoryBoxes(),
	turnRuns: {
		watchJob: async (_agentId: string, jobId: string) => {
			if (failWatch) throw new Error("no workflow");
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
		.values({ agentId: DEV, groupId: GROUP, kind: "chat" })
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

test("a command whose watcher could not start is not kept, so the retried step records it with one", async () => {
	const record = {
		id: crypto.randomUUID(),
		kind: "shell" as const,
		description: "the build",
		lifeMs: 60_000,
	};
	failWatch = true;
	await expect(host().start(record)).rejects.toThrow("no workflow");
	expect(await host().get(record.id)).toBeUndefined();
	failWatch = false;
	expect(await host().start(record)).toBe(true);
	expect(watched.filter((id) => id === record.id)).toHaveLength(1);
	await host().stop(record.id);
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
	const monitors: string[] = [1, 2, 3, 4].map(() => crypto.randomUUID());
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

test("an agent is found by its name, listed with its type beside the commands, and stopping it ends it", async () => {
	const id = crypto.randomUUID();
	await db.insert(chatsSessions).values({
		id,
		agentId: DEV,
		groupId: GROUP,
		kind: "helper",
		parentSessionId: sessionId,
	});
	await db.insert(chatsHelpers).values({
		sessionId: id,
		type: "planner",
		name: "scout",
		description: "the rent",
		runId: crypto.randomUUID(),
	});
	const scope = { agentId: DEV, groupId: GROUP, turnId, sessionId };
	const background = withHelpers(
		backgroundHost(deps, scope),
		helperTasks(deps, scope),
	);
	expect(await background.get("scout")).toMatchObject({
		id,
		name: "scout",
		kind: "agent",
		agentType: "planner",
		background: true,
		status: "running",
	});
	expect(await background.running("agent")).toBe(1);
	const listed = await background.inChat();
	expect(listed.find((record) => record.id === id)).toMatchObject({
		name: "scout",
		kind: "agent",
	});
	expect(listed.some((record) => record.kind === "shell")).toBe(true);

	expect(await background.stop("scout")).toEqual({});
	const [helper] = await db
		.select({
			status: chatsHelpers.status,
			stopReason: chatsHelpers.stopReason,
		})
		.from(chatsHelpers)
		.where(eq(chatsHelpers.sessionId, id));
	expect(helper).toEqual({ status: "ended", stopReason: "stopped" });
});
