import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { dirname } from "node:path";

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
const { and, eq, ne } = await import("drizzle-orm");
const { localBox } = await import("@superset/dev-runtime/localBox");
const { backgroundHost } = await import("./background-host");
const { helperTasks } = await import("./helper-tasks");
const { memoryBoxes } = await import("./scripted");
const { memorySessionLogs } = await import("./session-logs");
const { endJob } = await import("./job-watch");
const {
	endHelper,
	endLostHelpers,
	HELPER_CLAIM_MS,
	messageHelper,
	startHelper,
	stopIdleDev,
} = await import("./helpers");
const { openSession, rollOverSession } = await import("./sessions");
const { STALE_JOB_MS } = await import("./tidy");

type TurnDeps = import("./engine").TurnDeps;
type HelperRun = import("./helper-flow").HelperRun;

const ORG = crypto.randomUUID();
const GROUP = crypto.randomUUID();
const DEV = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const NOW = new Date("2026-12-18T12:00:00Z");
let runs: HelperRun[] = [];
let notices: string[] = [];
let deletedLogs: string[] = [];
let archivedLogs: string[] = [];
let failLogs = false;
let failedDeletes = 0;
let clock = NOW;
const J_BUILD = crypto.randomUUID();
const J_WATCH = crypto.randomUUID();
const J_OLD = crypto.randomUUID();
const J_NEW = crypto.randomUUID();

const box = localBox();
const boxes = memoryBoxes({ commands: () => box.commands });
const logs = memorySessionLogs();
const deps = {
	boxes,
	functionTurns: {
		sessionLog: logs.sessionLog,
		deleteSessionLog: async (sessionId: string) => {
			if (failLogs) {
				failedDeletes++;
				throw new Error("The realtime service did not delete it: 404");
			}
			deletedLogs.push(sessionId);
			await logs.deleteSessionLog(sessionId);
		},
		archiveSessionLog: async (sessionId: string) => {
			archivedLogs.push(sessionId);
		},
	},
	turnRuns: {
		start: async (turnId: string) => {
			notices.push(turnId);
			return { outcome: async () => ({ cancelled: true as const }) };
		},
		idleStop: async () => {},
		runHelper: async (run: HelperRun) => {
			runs.push(run);
		},
		agentsEnded: async () => {},
		watchJob: async () => {},
	},
	runner: {
		start: async () => {},
		cancel: async () => {},
		busy: async () => false,
	},
	idleTimeoutMs: 10 * 60_000,
	flags: { isFeatureEnabled: async () => true },
	now: () => clock,
} as unknown as TurnDeps;

let session: { id: string };
let turnId = "";
let calls = 0;

const parentOf = (sessionId: string, turn = turnId) => ({
	agentId: DEV,
	groupId: GROUP,
	threadId: null,
	sessionId,
	turnId: turn,
	userId: OWNER,
	canBackground: true,
});

const jobOf = async (id: string) => {
	const [job] = await db
		.select()
		.from(chatsJobs)
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)));
	return job ?? null;
};

const helperOf = async (id: string) => {
	const [helper] = await db
		.select()
		.from(chatsHelpers)
		.where(eq(chatsHelpers.sessionId, id));
	return helper ?? null;
};

const sessionRow = async (id: string) => {
	const [row] = await db
		.select()
		.from(chatsSessions)
		.where(eq(chatsSessions.id, id));
	return row ?? null;
};

async function startOne(sessionId: string, background = true) {
	const { id } = await startHelper(deps, parentOf(sessionId), {
		toolCallId: `call-${++calls}`,
		type: "researcher",
		description: "the rent",
		prompt: "Task: Find the rent",
		background,
	});
	const run = runs.at(-1) as HelperRun;
	return { id, run };
}

const rollOver = (s: { id: string }) =>
	rollOverSession(
		deps,
		{ ...s, agentId: DEV, groupId: GROUP, threadId: null },
		"the note",
		NOW,
	);

async function addTurn(status: "running" | "ended") {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: GROUP,
			runtime: "function",
			prompt: "x",
			status,
		})
		.returning({ id: chatsTurns.id });
	return turn?.id ?? "";
}

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Tidy", slug: `tidy-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `tidy-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db
		.insert(chatsGroups)
		.values({ id: GROUP, organizationId: ORG, kind: "group", title: "T" });
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		ownerUserId: OWNER,
		name: "Dev",
		color: "#F2B23E",
	});
});

beforeEach(async () => {
	await db.delete(chatsJobs).where(eq(chatsJobs.agentId, DEV));
	await db
		.delete(chatsSessions)
		.where(
			and(eq(chatsSessions.agentId, DEV), eq(chatsSessions.kind, "helper")),
		);
	session = await openSession(DEV, { groupId: GROUP, threadId: null });
	turnId = await addTurn("ended");
	runs = [];
	notices = [];
	deletedLogs = [];
	archivedLogs = [];
	failLogs = false;
	failedDeletes = 0;
	clock = NOW;
	await boxes.stop(DEV);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
	rmSync(dirname(box.dirs.agent), { recursive: true, force: true });
});

const host = () =>
	backgroundHost(deps, {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
		turnId,
		sessionId: session.id,
	});

const helpers = () =>
	helperTasks(deps, {
		agentId: DEV,
		groupId: GROUP,
		threadId: null,
		turnId,
		sessionId: session.id,
	});

test("an ended command is dropped once its notice is sent: the Dev's tools then find no such task", async () => {
	await host().start({
		id: J_BUILD,
		kind: "shell",
		description: "the build",
		lifeMs: 60_000,
	});
	await db
		.update(chatsJobs)
		.set({ status: "done", exitCode: 0, endedAt: NOW })
		.where(eq(chatsJobs.id, J_BUILD));

	await endJob(deps, DEV, J_BUILD);

	expect(notices).toHaveLength(1);
	expect(await jobOf(J_BUILD)).toBeNull();
	expect(await host().get(J_BUILD)).toBeUndefined();
	expect(await host().inChat()).toEqual([]);
});

test("the box stays up from a job's end until its notice turn has run", async () => {
	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(and(eq(chatsTurns.agentId, DEV), ne(chatsTurns.status, "ended")));
	await boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
	await db
		.update(chatsAgents)
		.set({ status: "idle", lastActiveAt: NOW })
		.where(eq(chatsAgents.id, DEV));
	await host().start({
		id: J_BUILD,
		kind: "shell",
		description: "the build",
		lifeMs: 60_000,
	});
	const pastIdle = () => new Date(clock.getTime() + deps.idleTimeoutMs + 1_000);
	clock = pastIdle();
	await db
		.update(chatsJobs)
		.set({ status: "done", exitCode: 0, endedAt: NOW })
		.where(eq(chatsJobs.id, J_BUILD));
	expect(await stopIdleDev(deps, DEV)).toBe(false);

	await endJob(deps, DEV, J_BUILD);
	clock = pastIdle();
	expect(await stopIdleDev(deps, DEV)).toBe(false);
	expect(await boxes.status(DEV)).not.toBeNull();

	await db
		.update(chatsTurns)
		.set({ status: "ended", endedAt: clock })
		.where(eq(chatsTurns.id, notices[0] ?? ""));
	expect(await stopIdleDev(deps, DEV)).toBe(true);
});

test("a command the Dev stopped itself is dropped with no notice", async () => {
	await host().start({
		id: J_WATCH,
		kind: "monitor",
		description: "the log",
		lifeMs: 60_000,
	});
	await host().stop(J_WATCH);

	await endJob(deps, DEV, J_WATCH);

	expect(notices).toEqual([]);
	expect(await jobOf(J_WATCH)).toBeNull();
});

test("an ended command its watcher never dropped goes an hour after it ended, at the idle stop", async () => {
	const ended = (id: string, at: Date) =>
		db.insert(chatsJobs).values({
			id,
			agentId: DEV,
			groupId: GROUP,
			sessionId: session.id,
			kind: "shell",
			status: "done",
			exitCode: 0,
			startedAt: at,
			endedAt: at,
		});
	await ended(J_OLD, new Date(NOW.getTime() - STALE_JOB_MS - 1));
	await ended(J_NEW, new Date(NOW.getTime() - 60_000));

	await stopIdleDev(deps, DEV);

	expect(await jobOf(J_OLD)).toBeNull();
	expect(await jobOf(J_NEW)).not.toBeNull();
});

test("a running command no watcher ended goes an hour after its time limit, at the idle stop", async () => {
	const started = (id: string, at: Date) =>
		db.insert(chatsJobs).values({
			id,
			agentId: DEV,
			groupId: GROUP,
			sessionId: session.id,
			kind: "shell",
			startedAt: at,
			lifeMs: 60_000,
		});
	const orphan = crypto.randomUUID();
	const working = crypto.randomUUID();
	await started(orphan, new Date(NOW.getTime() - STALE_JOB_MS - 60_001));
	await started(working, new Date(NOW.getTime() - STALE_JOB_MS));

	await stopIdleDev(deps, DEV);

	expect(await jobOf(orphan)).toBeNull();
	expect(await jobOf(working)).not.toBeNull();
});

test("a chat session's rollover drops its ended helpers with their sessions and logs, and keeps the session itself", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	const working = await startOne(session.id);
	deletedLogs = [];

	expect(await rollOver(session)).toBe(true);

	expect(await helperOf(done.id)).toBeNull();
	expect(await sessionRow(done.id)).toBeNull();
	expect(deletedLogs).toEqual([done.id]);
	expect((await helperOf(working.id))?.status).toBe("running");
	expect((await sessionRow(session.id))?.archivedAt).not.toBeNull();
});

test("an ended helper stays while its chat session is open, so it can still be messaged", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });

	expect((await helperOf(done.id))?.status).toBe("ended");
	expect(await helpers().get(done.id)).toMatchObject({ kind: "agent" });
});

test("a helper still working at rollover goes on, and is dropped once it ends and its notice is sent", async () => {
	const working = await startOne(session.id);
	await rollOver(session);
	expect((await helperOf(working.id))?.status).toBe("running");

	await endHelper(deps, working.run, { answer: "Rent is 1200." });

	expect(notices).toHaveLength(1);
	expect(await helperOf(working.id)).toBeNull();
	expect(await sessionRow(working.id)).toBeNull();
	expect(await helpers().get(working.id)).toBeUndefined();
});

test("an ended helper a running turn still waits for is kept until that turn ends", async () => {
	const waiting = await addTurn("running");
	const { id } = await startHelper(deps, parentOf(session.id, waiting), {
		toolCallId: `call-${++calls}`,
		type: "researcher",
		description: "the rent",
		prompt: "Task: Find the rent",
		background: false,
	});
	await endHelper(deps, runs.at(-1) as HelperRun, { answer: "Rent is 1200." });
	await rollOver(session);
	expect(await helperOf(id)).not.toBeNull();

	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(eq(chatsTurns.id, waiting));
	await stopIdleDev(deps, DEV);

	expect(await helperOf(id)).toBeNull();
});

test("a helper whose log could not be deleted keeps its rows, and goes at a later idle stop", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	failLogs = true;

	await rollOver(session);
	expect(await helperOf(done.id)).not.toBeNull();
	expect(await sessionRow(done.id)).not.toBeNull();

	failLogs = false;
	clock = new Date(NOW.getTime() + 60_000);
	await stopIdleDev(deps, DEV);

	expect(await helperOf(done.id)).toBeNull();
	expect(await sessionRow(done.id)).toBeNull();
	expect(deletedLogs).toContain(done.id);
});

test("a log whose delete keeps failing is tried again after as long again as it has failed, and its rows stay", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	failLogs = true;
	await rollOver(session);
	expect(failedDeletes).toBe(1);

	const at = async (minutes: number) => {
		clock = new Date(NOW.getTime() + minutes * 60_000);
		await stopIdleDev(deps, DEV);
		return failedDeletes;
	};
	expect(await at(0.5)).toBe(1);
	expect(await at(1)).toBe(2);
	expect(await at(1.5)).toBe(2);
	expect(await at(2)).toBe(3);
	expect(await at(3)).toBe(3);
	expect(await at(4)).toBe(4);
	expect(await helperOf(done.id)).not.toBeNull();
	expect(await sessionRow(done.id)).not.toBeNull();

	failLogs = false;
	await at(8);
	expect(await helperOf(done.id)).toBeNull();
	expect(await sessionRow(done.id)).toBeNull();
	expect(deletedLogs).toEqual([done.id]);
});

test("a chat's archived sessions and turns are kept for good", async () => {
	const first = session;
	await rollOver(first);
	await stopIdleDev(deps, DEV);

	expect(await sessionRow(first.id)).not.toBeNull();
	const turns = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	expect(turns).toHaveLength(1);
});

test("a chat session's log is archived at its rollover", async () => {
	const first = session;
	await rollOver(first);
	expect(archivedLogs).toEqual([first.id]);
});

test("a helper's log is archived when the helper ends, not at the next rollover: done, stopped or lost", async () => {
	const done = await startOne(session.id);
	expect(archivedLogs).toEqual([]);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	expect(archivedLogs).toEqual([done.id]);

	const stopped = await startOne(session.id);
	await helpers().stop(stopped.id);
	await endHelper(deps, stopped.run, { cancelled: true });
	expect(archivedLogs).toEqual([done.id, stopped.id]);

	const lost = await startOne(session.id);
	clock = new Date(NOW.getTime() + HELPER_CLAIM_MS + 1);
	await endLostHelpers(deps, DEV);
	expect(archivedLogs).toEqual([done.id, stopped.id, lost.id]);
});

test("a message to an ended helper whose log has expired finds no such agent", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	await logs.deleteSessionLog(done.id);

	await expect(
		messageHelper(deps, parentOf(session.id), {
			id: done.id,
			toolCallId: "call-late",
			message: "and 2023?",
			background: true,
		}),
	).rejects.toThrow(`No agent ${done.id} in this chat.`);
	expect((await helperOf(done.id))?.status).toBe("ended");
});
