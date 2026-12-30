import { afterAll, beforeAll, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { dirname } from "node:path";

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
const { localBox } = await import("@superset/dev-runtime/localBox");
const { devBoxClient } = await import("./box-exec");

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const watched: string[] = [];
let noWatch = false;
let sessionId = "";
let turnId = "";

const box = localBox();
const boxes = memoryBoxes({ commands: () => box.commands });
const deps = {
	boxes,
	turnRuns: {
		watchJob: async (_agentId: string, jobId: string) => {
			if (noWatch) throw new Error("no workflow");
			watched.push(jobId);
		},
	},
} as never;

const host = () =>
	backgroundHost(deps, {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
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
	rmSync(dirname(box.dirs.agent), { recursive: true, force: true });
});

test("a command is recorded once, found by id, and task_stop ends it with no notice", async () => {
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

test("a recorded command whose watch may not have started gets one again while it runs, not after", async () => {
	const background = host();
	const id = crypto.randomUUID();
	const record = {
		id,
		kind: "shell" as const,
		description: "the build",
		lifeMs: 60_000,
	};
	const watches = () => watched.filter((job) => job === id).length;
	await background.start(record);
	expect(watches()).toBe(1);
	expect(await background.start(record)).toBe(true);
	expect(watches()).toBe(2);
	await background.stop(id);
	await background.start(record);
	expect(watches()).toBe(2);
});

test("a command that gets no watch is not recorded, so it takes no place in the limit", async () => {
	const background = host();
	const id = crypto.randomUUID();
	noWatch = true;
	await expect(
		background.start({ id, kind: "shell", description: "x", lifeMs: 60_000 }),
	).rejects.toThrow("no workflow");
	noWatch = false;
	expect(await background.get(id)).toBeUndefined();
	expect(await background.running("shell")).toBe(0);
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
	expect([...new Set(watchedMonitors)].sort()).toEqual([...kept].sort());
	for (const id of kept) await background.stop(id);
});

test("an agent is found by its name, listed with its type beside the commands, and stopping it ends it and its command", async () => {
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
	const scope = {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
		turnId,
		sessionId,
	};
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

	await boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
	const client = devBoxClient(deps, DEV, async () => {});
	const { jobId } = await client.exec({
		callId: "work",
		sessionId: id,
		command: "sleep 30",
	});
	expect(await background.stop("scout")).toEqual({});
	expect(
		(
			await client.output({
				sessionId: id,
				jobId,
				fromOffset: 0,
				waitMs: 2_000,
			})
		).status,
	).toBe("killed");
	const [helper] = await db
		.select({
			status: chatsHelpers.status,
			stopReason: chatsHelpers.stopReason,
		})
		.from(chatsHelpers)
		.where(eq(chatsHelpers.sessionId, id));
	expect(helper).toEqual({ status: "ended", stopReason: "stopped" });
});
