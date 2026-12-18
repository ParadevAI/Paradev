import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { db } = await import("@superset/db/client");
const {
	chatsAgents,
	chatsGroups,
	chatsHelperMessages,
	chatsJobs,
	chatsSessions,
	chatsTriggers,
	chatsTurns,
	organizations,
	users,
} = await import("@superset/db/schema");
const { and, eq } = await import("drizzle-orm");
const { createExecServer, execServerHandler } = await import(
	"@superset/exec-server"
);
const { backgroundHost } = await import("./background-host");
const { memoryBoxes } = await import("./scripted");
const { endJob } = await import("./job-watch");
const { endHelper, startHelper, stopIdleDev } = await import("./helpers");
const { openSession, rollOverSession } = await import("./sessions");
const { clearJobFolders, STALE_JOB_MS } = await import("./tidy");
const { generateBoxKeys } = await import("./box-tokens");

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
let failLogs = false;
let failedDeletes = 0;
let clock = NOW;

const boxes = memoryBoxes();
const deps = {
	boxes,
	functionTurns: {
		deleteSessionLog: async (sessionId: string) => {
			if (failLogs) {
				failedDeletes++;
				throw new Error("The realtime service did not delete it: 404");
			}
			deletedLogs.push(sessionId);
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

let session: { id: string; generation: number };
let turnId = "";
let calls = 0;

const parentOf = (sessionId: string, turn = turnId) => ({
	agentId: DEV,
	groupId: GROUP,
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

const rollOver = (s: { id: string; generation: number }) =>
	rollOverSession(
		{ ...s, agentId: DEV, groupId: GROUP },
		"the note",
		NOW,
		deps,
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
	session = await openSession(DEV, GROUP);
	turnId = await addTurn("ended");
	runs = [];
	notices = [];
	deletedLogs = [];
	failLogs = false;
	failedDeletes = 0;
	clock = NOW;
	await boxes.stop(DEV);
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

const host = () =>
	backgroundHost(deps, {
		agentId: DEV,
		groupId: GROUP,
		turnId,
		sessionId: session.id,
	});

test("an ended command is dropped once its notice is sent: the Dev's tools then find no such task", async () => {
	await host().start({
		id: "j_build",
		kind: "shell",
		description: "the build",
		lifeMs: 60_000,
	});
	await db
		.update(chatsJobs)
		.set({ status: "exited", exitCode: 0, endedAt: NOW })
		.where(eq(chatsJobs.id, "j_build"));

	await endJob(deps, DEV, "j_build");

	expect(notices).toHaveLength(1);
	expect(await jobOf("j_build")).toBeNull();
	expect(await host().get("j_build")).toBeUndefined();
	expect(await host().inChat()).toEqual([]);
});

test("a command the Dev stopped itself is dropped with no notice", async () => {
	await host().start({
		id: "j_watch",
		kind: "monitor",
		description: "the log",
		lifeMs: 60_000,
	});
	await host().stop("j_watch");

	await endJob(deps, DEV, "j_watch");

	expect(notices).toEqual([]);
	expect(await jobOf("j_watch")).toBeNull();
});

test("an ended command its watcher never dropped goes an hour after it ended, at the idle stop", async () => {
	const ended = (id: string, at: Date) =>
		db.insert(chatsJobs).values({
			id,
			agentId: DEV,
			groupId: GROUP,
			sessionId: session.id,
			kind: "shell",
			status: "exited",
			exitCode: 0,
			startedAt: at,
			endedAt: at,
		});
	await ended("j_old", new Date(NOW.getTime() - STALE_JOB_MS - 1));
	await ended("j_new", new Date(NOW.getTime() - 60_000));

	await stopIdleDev(deps, DEV);

	expect(await jobOf("j_old")).toBeNull();
	expect(await jobOf("j_new")).not.toBeNull();
});

test("a chat session's rollover drops its ended helpers with their sessions, messages and logs, and keeps the session itself", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	await db
		.insert(chatsHelperMessages)
		.values({ sessionId: done.id, text: "late" });
	const working = await startOne(session.id);
	deletedLogs = [];

	expect(await rollOver(session)).toBe(true);

	expect(await jobOf(done.id)).toBeNull();
	expect(await sessionRow(done.id)).toBeNull();
	expect(
		await db
			.select()
			.from(chatsHelperMessages)
			.where(eq(chatsHelperMessages.sessionId, done.id)),
	).toEqual([]);
	expect(deletedLogs).toEqual([done.id]);
	expect((await jobOf(working.id))?.status).toBe("running");
	expect((await sessionRow(session.id))?.archivedAt).not.toBeNull();
});

test("an ended helper stays while its chat session is open, so it can still be messaged", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });

	expect((await jobOf(done.id))?.status).toBe("exited");
	expect(await host().get(done.id)).toMatchObject({ kind: "agent" });
});

test("a helper still working at rollover goes on, and is dropped once it ends and its notice is sent", async () => {
	const working = await startOne(session.id);
	await rollOver(session);
	expect((await jobOf(working.id))?.status).toBe("running");

	await endHelper(deps, working.run, { answer: "Rent is 1200." });

	expect(notices).toHaveLength(1);
	expect(await jobOf(working.id)).toBeNull();
	expect(await sessionRow(working.id)).toBeNull();
	expect(await host().get(working.id)).toBeUndefined();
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
	expect(await jobOf(id)).not.toBeNull();

	await db
		.update(chatsTurns)
		.set({ status: "ended" })
		.where(eq(chatsTurns.id, waiting));
	await stopIdleDev(deps, DEV);

	expect(await jobOf(id)).toBeNull();
});

test("a helper whose log could not be deleted keeps its rows, and goes at a later idle stop", async () => {
	const done = await startOne(session.id);
	await endHelper(deps, done.run, { answer: "Rent is 1200." });
	failLogs = true;

	await rollOver(session);
	expect(await jobOf(done.id)).not.toBeNull();
	expect(await sessionRow(done.id)).not.toBeNull();

	failLogs = false;
	clock = new Date(NOW.getTime() + 60_000);
	await stopIdleDev(deps, DEV);

	expect(await jobOf(done.id)).toBeNull();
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
	expect(await jobOf(done.id)).not.toBeNull();
	expect(await sessionRow(done.id)).not.toBeNull();

	failLogs = false;
	await at(8);
	expect(await jobOf(done.id)).toBeNull();
	expect(await sessionRow(done.id)).toBeNull();
	expect(deletedLogs).toEqual([done.id]);
});

test("a trigger session's helpers, ended at its rollover, lose their job rows at the next idle stop, and the trigger session keeps its messages", async () => {
	const [trigger] = await db
		.insert(chatsTriggers)
		.values({ agentId: DEV, groupId: GROUP, kind: "task_comments", title: "t" })
		.returning({ id: chatsTriggers.id });
	const triggerId = trigger?.id ?? null;
	const own = await openSession(DEV, GROUP, triggerId);
	await db
		.insert(chatsHelperMessages)
		.values({ sessionId: own.id, text: "from the chat" });
	const working = await startOne(own.id, false);
	await rollOverSession(
		{ ...own, agentId: DEV, groupId: GROUP, triggerId },
		null,
		NOW,
		deps,
	);
	expect((await jobOf(working.id))?.status).toBe("killed");

	await stopIdleDev(deps, DEV);

	expect(await jobOf(working.id)).toBeNull();
	expect(await sessionRow(working.id)).toBeNull();
	expect(await sessionRow(own.id)).not.toBeNull();
	expect(
		await db
			.select({ text: chatsHelperMessages.text })
			.from(chatsHelperMessages)
			.where(eq(chatsHelperMessages.sessionId, own.id)),
	).toEqual([{ text: "from the chat" }]);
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

test("the box's job folders of ended sessions go when nothing runs in them, and a stopped box is not started for it", async () => {
	const dir = mkdtempSync(join(tmpdir(), "tidy-"));
	const root = join(dir, "jobs");
	const server = createExecServer({ root, cwd: dir });
	try {
		const handle = execServerHandler(server, () => true);
		const keys = await generateBoxKeys();
		const boxDeps = {
			...deps,
			boxKeys: () => keys,
			execFetch: (url: string, init: RequestInit) =>
				handle(new Request(`http://box${url}`, init)),
		} as TurnDeps;
		const archived = session;
		await rollOver(archived);
		const open = await openSession(DEV, GROUP);
		const gone = crypto.randomUUID();
		const busy = crypto.randomUUID();
		for (const id of [archived.id, open.id, gone])
			mkdirSync(join(root, id), { recursive: true });
		await server.call("process/start", {
			processId: "j_sleep",
			callId: "c-sleep",
			sessionId: busy,
			command: "sleep 30",
		});

		expect(await clearJobFolders(boxDeps, DEV, { jobsDir: root })).toEqual([]);
		expect(existsSync(join(root, archived.id))).toBe(true);

		await boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
		const cleared = await clearJobFolders(boxDeps, DEV, {
			jobsDir: root,
			waitMs: 2_000,
		});

		expect(cleared.sort()).toEqual([archived.id, gone].sort());
		expect(existsSync(join(root, archived.id))).toBe(false);
		expect(existsSync(join(root, gone))).toBe(false);
		expect(existsSync(join(root, open.id))).toBe(true);
		expect(existsSync(join(root, busy))).toBe(true);
	} finally {
		server.stopAll();
		rmSync(dir, { recursive: true, force: true });
	}
});
