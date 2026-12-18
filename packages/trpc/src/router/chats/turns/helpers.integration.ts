import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";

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
const {
	endHelper,
	MAX_BACKGROUND_HELPERS,
	MAX_IN_TURN_HELPERS,
	messageHelper,
	runHelperStep,
	startHelper,
	subagentActions,
	waitedHelpers,
} = await import("./helpers");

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

test("a trigger's turn starts no helper, new or by a message to an ended one", async () => {
	const { id } = await startOne();
	const [run] = runs;
	if (!run) throw new Error("no run");
	await endHelper(deps, run, { answer: "Rent is 1200." });
	runs = [];
	const trigger = { ...parent, canBackground: false, trigger: true };
	const refusal = "A trigger's turn starts no agents";
	await expect(
		startHelper(deps, trigger, {
			toolCallId: `call-${++calls}`,
			type: "researcher",
			description: "the rent",
			prompt: "Task: Find the rent",
			background: false,
		}),
	).rejects.toThrow(refusal);
	await expect(
		messageHelper(deps, trigger, {
			id,
			message: "And the deposit",
			background: false,
		}),
	).rejects.toThrow(refusal);
	expect(runs).toEqual([]);
	expect((await jobOf(id))?.status).not.toBe("running");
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

/** Helper jobs as rows alone: `waiting` ones are kept in the parent turn. */
async function helperJobs(
	n: number,
	fields: {
		waiting?: boolean;
		startedAt?: Date;
		turnId?: string;
		claimed?: boolean;
	} = {},
) {
	const ids = Array.from({ length: n }, () => crypto.randomUUID());
	await db.insert(chatsJobs).values(
		ids.map((id, i) => ({
			id,
			agentId: DEV,
			groupId: GROUP,
			turnId: parent.turnId,
			sessionId: parent.sessionId,
			kind: "helper" as const,
			description: "the rent",
			agentType: "researcher",
			background: !fields.waiting,
			waitingTurnId: fields.waiting ? (fields.turnId ?? parent.turnId) : null,
			startedAt: new Date((fields.startedAt ?? now).getTime() + i),
			claimedAt: fields.claimed === false ? null : now,
		})),
	);
	return ids;
}

const end = (id: string) =>
	db
		.update(chatsJobs)
		.set({
			status: "exited",
			exitCode: 0,
			result: "Rent is 1200.",
			endedAt: now,
		})
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)));

test(`helpers kept in turns count toward the Dev's ${MAX_BACKGROUND_HELPERS} in the background`, async () => {
	await helperJobs(MAX_IN_TURN_HELPERS, { waiting: true });
	await helperJobs(MAX_BACKGROUND_HELPERS - MAX_IN_TURN_HELPERS);
	await expect(startOne()).rejects.toThrow(
		`${MAX_BACKGROUND_HELPERS} agents are working in the background already`,
	);
	expect(runs).toEqual([]);
});

test("a turn's helpers move to the background only while there is room there, and the turn waits for the rest", async () => {
	const threeMinutesAgo = new Date(now.getTime() - 3 * 60_000);
	const busy = await helperJobs(MAX_BACKGROUND_HELPERS - 1);
	const kept = await helperJobs(2, {
		waiting: true,
		startedAt: threeMinutesAgo,
	});
	expect(await waitedHelpers(deps, parent.turnId, kept)).toBeNull();
	expect((await jobOf(kept[0] ?? ""))?.background).toBe(true);
	expect((await jobOf(kept[1] ?? ""))?.waitingTurnId).toBe(parent.turnId);

	await end(busy[0] ?? "");
	await end(kept[1] ?? "");
	const parts = await waitedHelpers(deps, parent.turnId, kept);
	expect(parts?.[0]).toContain("moved to the background");
	expect(parts?.[1]).toStartWith("Rent is 1200.");
});

test("an agent call cut off by a step that stopped finds its helper, and whether the turn waits for it", async () => {
	const actions = subagentActions(deps, parent);
	await startOne({ background: false });
	await startOne();
	expect(await actions.findStarted?.(`call-${calls - 1}`)).toMatchObject({
		inTurn: true,
	});
	expect(await actions.findStarted?.(`call-${calls}`)).toMatchObject({
		inTurn: false,
	});
	expect(await actions.findStarted?.("call-none")).toBeNull();
});

test("a turn whose helper's run never started gets that helper's end at once, in the turn and not as a notice", async () => {
	const [question] = await db
		.insert(chatsTurns)
		.values({
			agentId: DEV,
			groupId: GROUP,
			runtime: "function",
			prompt: "q",
			parentTurnId: parent.turnId,
		})
		.returning({ id: chatsTurns.id });
	const turnId = question?.id ?? "";
	const ids = await helperJobs(1, {
		waiting: true,
		turnId,
		claimed: false,
		startedAt: new Date(now.getTime() - 3 * 60_000),
	});
	const parts = await waitedHelpers(deps, turnId, ids);
	expect(parts?.[0]).toContain("Lost: its run never started");
	expect(notices).toEqual([]);
});

const promptOf = async (turnId: string) => {
	const [turn] = await db
		.select({ prompt: chatsTurns.prompt })
		.from(chatsTurns)
		.where(eq(chatsTurns.id, turnId));
	return turn?.prompt ?? "";
};

test("a message a helper had no step left to read comes back with its end, in its notice or its turn", async () => {
	const tell = (id: string) =>
		messageHelper(deps, parent, {
			id,
			message: "Also check the bills",
			background: true,
		});
	const { id } = await startOne();
	const [run] = runs;
	if (!run) throw new Error("no run");
	await claim(id);
	expect(await tell(id)).toBe("queued");
	await endHelper(deps, run, { answer: "Rent is 1200." });
	const [notice] = notices;
	expect(await promptOf(notice ?? "")).toContain(
		"It ended before it read your message:\n- Also check the bills",
	);

	const kept = await startOne({ background: false });
	const keptRun = runs.at(-1);
	if (!keptRun) throw new Error("no run");
	await claim(kept.id);
	expect(await tell(kept.id)).toBe("queued");
	await endHelper(deps, keptRun, { answer: "Rent is 1200." });
	expect(ended).toEqual([parent.turnId]);
	const [part] = (await waitedHelpers(deps, parent.turnId, [kept.id])) ?? [];
	expect(part).toContain(
		"It ended before it read your message:\n- Also check the bills",
	);
});

test("a helper's end retried after its job closed still sends its notice, and a stopped helper's sends none", async () => {
	const { id } = await startOne();
	const [run] = runs;
	if (!run) throw new Error("no run");
	await claim(id);
	await db
		.update(chatsJobs)
		.set({
			status: "exited",
			exitCode: 0,
			result: "Rent is 1200.",
			endedAt: now,
		})
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, id)));
	await endHelper(deps, run, { answer: "Rent is 1200." });
	expect(notices).toHaveLength(1);
	expect(await promptOf(notices[0] ?? "")).toContain(
		"<result>Rent is 1200.</result>",
	);

	const stopped = await startOne();
	const stoppedRun = runs.at(-1);
	if (!stoppedRun) throw new Error("no run");
	await db
		.update(chatsJobs)
		.set({ status: "killed", endedAt: now })
		.where(and(eq(chatsJobs.agentId, DEV), eq(chatsJobs.id, stopped.id)));
	await endHelper(deps, stoppedRun, { answer: "Rent is 1200." });
	expect(notices).toHaveLength(1);
});
