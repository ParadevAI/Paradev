import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../../test/stub";

stub(await import("../../publish"), { publishChats: () => {} });

const { db } = await import("@superset/db/client");
const { chatsAgents, chatsGroups, chatsTurns, organizations, users } =
	await import("@superset/db/schema");
const { eq } = await import("drizzle-orm");
const { finishTurn } = await import("../engine");
const { stopIdleDev } = await import("../helpers");
const { inlineTurnRuns } = await import("../inline-runs");
const { memoryBoxes } = await import("../scripted");
const { idleStopDue, scheduleIdleStop } = await import("./idle-stop");
const { runIdleStop } = await import("./idle-stop-flow");

type TurnDeps = import("../engine").TurnDeps;

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const CHAT = crypto.randomUUID();
const DEV = crypto.randomUUID();
const MINUTE = 60_000;
const START = new Date("2026-12-18T12:00:00Z").getTime();

let now = START;
let started: Date[] = [];
let run: Promise<void> | null = null;
let asleep: { until: Date; wake: () => void } | null = null;
let onSleep = () => {};
let deps: TurnDeps;

const sleepUntil = (until: Date) =>
	new Promise<void>((wake) => {
		asleep = { until, wake };
		onSleep();
	});

/** Moves the clock, and lets a run whose time has come go on until it sleeps again or ends. */
async function advanceTo(time: number) {
	now = time;
	if (!asleep || asleep.until.getTime() > now) return;
	const { wake } = asleep;
	asleep = null;
	const again = new Promise<void>((resolve) => {
		onSleep = resolve;
	});
	wake();
	await Promise.race([run, again]);
}

const boxUp = async () => (await deps.boxes.status(DEV)) !== null;

/** What a turn's end does for the idle stop: the Dev was active until now, and its stop is scheduled. */
async function workEnds() {
	await db
		.update(chatsAgents)
		.set({ lastActiveAt: new Date(now) })
		.where(eq(chatsAgents.id, DEV));
	await scheduleIdleStop(deps, DEV);
}

const setWaiting = (idleStopAt: Date | null) =>
	db.update(chatsAgents).set({ idleStopAt }).where(eq(chatsAgents.id, DEV));

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Idle Org", slug: `idle-${Date.now()}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `idle-${Date.now()}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(chatsGroups).values({
		id: CHAT,
		organizationId: ORG,
		kind: "group",
		title: "Idle",
		createdBy: OWNER,
	});
	await db.insert(chatsAgents).values({
		id: DEV,
		organizationId: ORG,
		kind: "custom",
		name: "Idle",
		color: "#F2B23E",
		ownerUserId: OWNER,
	});
});

beforeEach(async () => {
	now = START;
	started = [];
	run = null;
	asleep = null;
	await db
		.update(chatsAgents)
		.set({ status: "idle", idleStopAt: null, lastActiveAt: null })
		.where(eq(chatsAgents.id, DEV));
	deps = {
		boxes: memoryBoxes(),
		runner: { busy: async () => false },
		turnRuns: {
			free: async () => {},
			idleStop: async (agentId: string, at: Date) => {
				started.push(at);
				run = runIdleStop(at, {
					sleepUntil,
					due: (time) =>
						idleStopDue(deps, { agentId, at: time, stop: stopIdleDev }),
				});
			},
		},
		idleTimeoutMs: 10 * MINUTE,
		now: () => new Date(now),
	} as unknown as TurnDeps;
	await deps.boxes.wake(DEV, { boxId: "box_1", credential: "", env: {} });
});

afterAll(async () => {
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(eq(users.id, OWNER));
});

test("thirty turn ends in an hour start one run, and the box stops ten minutes after the last", async () => {
	for (let turn = 0; turn < 30; turn++) {
		await advanceTo(START + turn * 2 * MINUTE);
		await workEnds();
	}
	const last = START + 29 * 2 * MINUTE;
	for (let minute = 1; minute <= 10; minute++) {
		await advanceTo(last + minute * MINUTE);
		expect(await boxUp()).toBe(true);
	}
	await advanceTo(last + 10 * MINUTE + 1_000);
	expect(await boxUp()).toBe(false);
	await run;
	expect(started).toHaveLength(1);
});

test("a turn that ends while its Dev's box is up starts the run for ten minutes later", async () => {
	const at = new Date(now);
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: CHAT,
			prompt: "go",
			startedBy: "notice",
			status: "running",
			runtime: "function",
			startedAt: at,
			settledAt: at,
		})
		.returning({ id: chatsTurns.id });
	await finishTurn(deps, turn?.id ?? "", { timedOut: false, logged: true });
	expect(started).toEqual([new Date(START + 10 * MINUTE + 1_000)]);
});

test("ends at the same moment start one run", async () => {
	await Promise.all(
		Array.from({ length: 10 }, () => scheduleIdleStop(deps, DEV)),
	);
	expect(started).toHaveLength(1);
});

test("a lost run counts as none once its time is well past, however often the Dev worked since", async () => {
	await setWaiting(new Date(START + 10 * MINUTE));
	for (const minute of [4, 8, 12]) {
		now = START + minute * MINUTE;
		await scheduleIdleStop(deps, DEV);
	}
	expect(started).toHaveLength(0);
	now = START + 16 * MINUTE;
	await scheduleIdleStop(deps, DEV);
	expect(started).toHaveLength(1);
});

test("a run that could not start leaves room for the next", async () => {
	const { idleStop } = deps.turnRuns;
	deps.turnRuns.idleStop = async () => {
		throw new Error("no runs");
	};
	await expect(scheduleIdleStop(deps, DEV)).rejects.toThrow("no runs");
	deps.turnRuns.idleStop = idleStop;
	await scheduleIdleStop(deps, DEV);
	expect(started).toHaveLength(1);
});

test("a check tried again after it set its next time keeps that time", async () => {
	const at = new Date(START);
	await setWaiting(at);
	await db
		.update(chatsAgents)
		.set({ lastActiveAt: new Date(START - 3 * MINUTE) })
		.where(eq(chatsAgents.id, DEV));
	const check = { agentId: DEV, at, stop: stopIdleDev };
	const next = await idleStopDue(deps, check);
	expect(next).toEqual(new Date(START + 7 * MINUTE + 1_000));
	expect(await idleStopDue(deps, { ...check, retried: true })).toEqual(next);
	expect(await idleStopDue(deps, check)).toBeNull();
});

test("where turns run in this process, the idle stop waits until its time and stops the box", async () => {
	const runs = inlineTurnRuns(() => deps, { sleepUntil });
	const stopped = new Promise<void>((resolve) => {
		const { stop } = deps.boxes;
		deps.boxes.stop = async (agentId) => {
			await stop(agentId);
			resolve();
		};
	});
	deps.turnRuns.idleStop = runs.idleStop;
	await scheduleIdleStop(deps, DEV);
	const until = START + 10 * MINUTE + 1_000;
	expect(asleep?.until).toEqual(new Date(until));
	now = until;
	asleep?.wake();
	await stopped;
	expect(await boxUp()).toBe(false);
});
