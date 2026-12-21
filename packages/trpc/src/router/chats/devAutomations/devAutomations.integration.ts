import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

stub(await import("../publish"), { publishChats: () => {} });

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
const { LOOP_OUTSIDE_FLAG } = await import("../turns/loop-outside");
const loopOrgs = new Set<string>();
stub(posthog, {
	isFeatureEnabled: (flag: string, id: string) =>
		Promise.resolve(flag === LOOP_OUTSIDE_FLAG ? loopOrgs.has(id) : true),
});
const {
	automationEvents,
	automationRuns,
	automations,
	automationTriggers,
	chatsGroupMembers,
	chatsTurns,
	members,
	organizations,
	subscriptions,
	users,
} = await import("@superset/db/schema");
const { and, eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { automationRouter } = await import("../../automation");
const { dispatchAutomation } = await import("../../automation/dispatch");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { claimTurn, finishTurn } = await import("../turns/engine");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { generateBoxKeys } = await import("../turns/box-tokens");
const keys = generateBoxKeys();

type TurnDeps = import("../turns/engine").TurnDeps;

const ORG = crypto.randomUUID();
const OFF_ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const OFF_OWNER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER, OUTSIDER, OFF_OWNER];
const suffix = Date.now();
const COLOR = "#F2B23E";
const WEBHOOK = [{ config: { kind: "webhook" as const } }];

const callerFor = (userId: string, organizationId = ORG) =>
	createCallerFactory(
		createTRPCRouter({ chats: chatsRouter, automation: automationRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: organizationId },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);
const outsider = callerFor(OUTSIDER);
const offOwner = callerFor(OFF_OWNER, OFF_ORG);

const code = (call: Promise<unknown>) =>
	call.then(
		() => "OK",
		(error: { code?: string }) => error.code,
	);

const started: string[] = [];
let deps: TurnDeps;

beforeAll(async () => {
	loopOrgs.add(ORG);
	await db.insert(organizations).values([
		{ id: ORG, name: "Dev Automations", slug: `dev-automations-${suffix}` },
		{ id: OFF_ORG, name: "Loop Off", slug: `dev-automations-off-${suffix}` },
	]);
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `dev-automations-${index}-${suffix}@example.com`,
			organizationIds: [id === OFF_OWNER ? OFF_ORG : ORG],
		})),
	);
	await db.insert(members).values(
		PEOPLE.map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: userId === OFF_OWNER ? OFF_ORG : ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
	await db.insert(subscriptions).values(
		[ORG, OFF_ORG].map((referenceId) => ({
			id: crypto.randomUUID(),
			plan: "pro",
			referenceId,
			status: "active",
		})),
	);
});

beforeEach(() => {
	started.length = 0;
	deps = {
		boxes: memoryBoxes(),
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: {
			start: async (turnId) => {
				started.push(turnId);
				return { outcome: async () => ({ cancelled: true }) };
			},
			idleStop: async () => {},
			settled: async () => {},
			free: async () => {},
			watchJob: async () => {},
			runHelper: async () => {},
			agentsEnded: async () => {},
		},
		flags: posthog,
		boxKeys: () => keys,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
	};
	setChatsTurnRuntime(deps);
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db
		.delete(organizations)
		.where(inArray(organizations.id, [ORG, OFF_ORG]));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

async function ownersDev() {
	return owner.chats.createDev({
		organizationId: ORG,
		name: `Scout ${crypto.randomUUID().slice(0, 6)}`,
		color: COLOR,
		description: "Watches the build",
	});
}

async function automationRow(id: string) {
	const [row] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, id));
	if (!row) throw new Error("no automation");
	return row;
}

/** A webhook event for the automation's trigger, as ingest stores it. */
async function webhookEvent(automationId: string, payload: unknown) {
	const created = await automationRow(automationId);
	const [event] = await db
		.insert(automationEvents)
		.values({
			organizationId: created.organizationId,
			provider: "webhook",
			eventType: "webhook",
			externalEventId: crypto.randomUUID(),
			title: "Webhook delivery",
			payload,
		})
		.returning({ id: automationEvents.id });
	if (!event) throw new Error("no event");
	return event.id;
}

async function dispatchEvent(automationId: string, eventId: string) {
	const [trigger] = await db
		.select({ id: automationTriggers.id })
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, automationId));
	if (!trigger) throw new Error("no trigger");
	return dispatchAutomation({
		automation: await automationRow(automationId),
		relayUrl: "",
		trigger: { triggerId: trigger.id, eventId },
	});
}

const turnsOfRun = (runId: string) =>
	db.select().from(chatsTurns).where(eq(chatsTurns.automationRunId, runId));

test("a person's own Dev: its owner makes, lists and changes its automations; others are refused", async () => {
	const { dev, group } = await ownersDev();
	const created = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "Nightly check",
		prompt: "Check the build and tell me what broke.",
		triggers: WEBHOOK,
	});
	expect(created).toMatchObject({
		devId: dev.id,
		chatId: group.id,
		ownerUserId: OWNER,
		enabled: true,
	});
	expect(created.triggers.map((trigger) => trigger.kind)).toEqual(["webhook"]);

	const secret = await owner.chats.devAutomations.rotateWebhookSecret({
		triggerId: created.triggers[0]?.id ?? "",
	});
	expect(secret.token).toStartWith(secret.prefix);

	expect(
		(await owner.chats.devAutomations.list({ devId: dev.id })).map(
			(row) => row.id,
		),
	).toEqual([created.id]);
	const renamed = await owner.chats.devAutomations.update({
		id: created.id,
		name: "Morning check",
	});
	expect(renamed.name).toBe("Morning check");
	expect(
		(await owner.chats.devAutomations.pause({ id: created.id })).enabled,
	).toBe(false);
	expect(
		(await owner.chats.devAutomations.resume({ id: created.id })).enabled,
	).toBe(true);

	const create = (caller: typeof member) =>
		code(
			caller.chats.devAutomations.create({
				devId: dev.id,
				chatId: group.id,
				name: "Not mine",
				prompt: "Do it.",
				triggers: WEBHOOK,
			}),
		);
	expect(await create(member)).toBe("FORBIDDEN");
	expect(await create(outsider)).toBe("FORBIDDEN");
	expect(await code(member.chats.devAutomations.list({ devId: dev.id }))).toBe(
		"FORBIDDEN",
	);
	for (const call of [
		() =>
			member.chats.devAutomations.update({ id: created.id, name: "Mine now" }),
		() => member.chats.devAutomations.pause({ id: created.id }),
		() => member.chats.devAutomations.runs({ id: created.id }),
		() => member.chats.devAutomations.delete({ id: created.id }),
		() =>
			member.chats.devAutomations.rotateWebhookSecret({
				triggerId: created.triggers[0]?.id ?? "",
			}),
	]) {
		expect(await code(call())).toBe("NOT_FOUND");
	}

	await owner.chats.devAutomations.delete({ id: created.id });
	expect(await owner.chats.devAutomations.list({ devId: dev.id })).toEqual([]);
});

test("a group's Dev: any member of the group may use it, only the author changes an automation, and an outsider is refused", async () => {
	const { group, dev } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Release",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	const input = {
		devId: dev.id,
		chatId: group.id,
		name: "Release notes",
		prompt: "Write the release notes.",
		triggers: WEBHOOK,
	};
	const created = await member.chats.devAutomations.create(input);
	expect(created.ownerUserId).toBe(MEMBER);
	expect(await code(outsider.chats.devAutomations.create(input))).toBe(
		"FORBIDDEN",
	);
	expect(
		await code(
			owner.chats.devAutomations.update({
				id: created.id,
				prompt: "Something else.",
			}),
		),
	).toBe("FORBIDDEN");
	expect(
		await code(owner.chats.devAutomations.resume({ id: created.id })),
	).toBe("FORBIDDEN");
	expect(
		(await owner.chats.devAutomations.pause({ id: created.id })).enabled,
	).toBe(false);
	expect(
		await code(outsider.chats.devAutomations.runs({ id: created.id })),
	).toBe("NOT_FOUND");
});

test("a Dev whose organization does not run Devs outside the box cannot be a target", async () => {
	const { dev, group } = await offOwner.chats.createDev({
		organizationId: OFF_ORG,
		name: "Off",
		color: COLOR,
		description: "Has no loop outside",
	});
	const refused = await offOwner.chats.devAutomations
		.create({
			devId: dev.id,
			chatId: group.id,
			name: "Never",
			prompt: "Run.",
			triggers: WEBHOOK,
		})
		.catch((error: { code: string; message: string }) => error);
	expect(refused).toMatchObject({ code: "PRECONDITION_FAILED" });
	expect((refused as { message: string }).message).toContain(LOOP_OUTSIDE_FLAG);
});

test("the automation procedures never return, run or change a Dev automation", async () => {
	const { dev, group } = await ownersDev();
	const created = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "Hidden from automations",
		prompt: "Stay on the Devs page.",
		triggers: WEBHOOK,
	});
	const { runId } = (await dispatchEvent(
		created.id,
		await webhookEvent(created.id, { ok: true }),
	)) as { runId: string };

	expect((await owner.automation.list()).map((row) => row.id)).not.toContain(
		created.id,
	);
	expect(
		(await owner.automation.list({ archived: true })).map((row) => row.id),
	).not.toContain(created.id);
	expect(
		(await owner.automation.listOrgRuns({})).runs.map((run) => run.id),
	).not.toContain(runId);
	expect(
		(await owner.automation.latestRuns()).map((run) => run.automationId),
	).not.toContain(created.id);
	expect(await owner.automation.runPayload({ runId })).toEqual({
		payload: null,
		provider: null,
		receivedAt: null,
	});
	for (const call of [
		() => owner.automation.get({ id: created.id }),
		() => owner.automation.getPrompt({ id: created.id }),
		() => owner.automation.listRuns({ automationId: created.id }),
		() => owner.automation.update({ id: created.id, name: "Moved" }),
		() => owner.automation.setPrompt({ id: created.id, prompt: "Other" }),
		() => owner.automation.setEnabled({ id: created.id, enabled: false }),
		() => owner.automation.runNow({ id: created.id }),
		() => owner.automation.archive({ id: created.id }),
		() => owner.automation.versions.list({ automationId: created.id }),
		() =>
			owner.automation.rotateWebhookSecret({
				triggerId: created.triggers[0]?.id ?? "",
			}),
	]) {
		expect(await code(call())).toBe("NOT_FOUND");
	}
	expect((await automationRow(created.id)).name).toBe(
		"Hidden from automations",
	);
});

test("a matching event becomes one turn for the Dev in its chat, and the same event again runs nothing", async () => {
	const { dev, group } = await ownersDev();
	const created = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "Deploy watch",
		prompt: "Tell me if the deploy failed.",
		triggers: WEBHOOK,
	});
	const eventId = await webhookEvent(created.id, { deploy: "failed" });

	const first = await dispatchEvent(created.id, eventId);
	expect(first.status).toBe("dispatched");
	const runId = (first as { runId: string }).runId;
	expect(await dispatchEvent(created.id, eventId)).toEqual({
		status: "conflict",
	});

	const turns = await turnsOfRun(runId);
	expect(turns).toHaveLength(1);
	const [turn] = turns;
	expect(turn).toMatchObject({
		agentId: dev.id,
		groupId: group.id,
		userId: OWNER,
		startedBy: "automation",
		runtime: "function",
		status: "queued",
	});
	expect(turn?.prompt).toStartWith(
		"## Automation\nAutomation: Deploy watch\nTrigger: webhook\nTime: ",
	);
	expect(turn?.prompt).toContain("Tell me if the deploy failed.");
	expect(turn?.prompt).toContain('"deploy": "failed"');
	expect(started).toEqual([turn?.id ?? ""]);
	const runs = await db
		.select()
		.from(automationRuns)
		.where(eq(automationRuns.automationId, created.id));
	expect(runs.map((run) => run.status)).toEqual(["dispatched"]);
});

test("the run's status follows its turn, and a second run waits behind the running one in the chat", async () => {
	const { dev, group } = await ownersDev();
	const created = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "Status",
		prompt: "Report.",
		triggers: WEBHOOK,
	});
	const status = async () =>
		(await owner.chats.devAutomations.runs({ id: created.id })).map((run) => ({
			status: run.status,
			error: run.error,
		}));

	const first = (await dispatchEvent(
		created.id,
		await webhookEvent(created.id, { n: 1 }),
	)) as { runId: string };
	const [firstTurn] = await turnsOfRun(first.runId);
	expect(await status()).toEqual([{ status: "queued", error: null }]);
	expect(await claimTurn(deps, firstTurn?.id ?? "")).toEqual({
		kind: "run",
		runtime: "function",
	});
	expect(await status()).toEqual([{ status: "running", error: null }]);

	const second = (await dispatchEvent(
		created.id,
		await webhookEvent(created.id, { n: 2 }),
	)) as { runId: string };
	const [secondTurn] = await turnsOfRun(second.runId);
	expect(await claimTurn(deps, secondTurn?.id ?? "")).toEqual({ kind: "wait" });

	await finishTurn(deps, firstTurn?.id ?? "", {
		error: "the build log was empty",
	});
	await claimTurn(deps, secondTurn?.id ?? "");
	await finishTurn(deps, secondTurn?.id ?? "", {});
	expect(await status()).toEqual([
		{ status: "succeeded", error: null },
		{ status: "failed", error: "the build log was empty" },
	]);
});

test("a run whose author lost access to the Dev is rejected and starts no turn", async () => {
	const { group, dev } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Support",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	const created = await member.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "Support digest",
		prompt: "Summarise the tickets.",
		triggers: WEBHOOK,
	});
	const eventId = await webhookEvent(created.id, { tickets: 4 });
	await db
		.delete(chatsGroupMembers)
		.where(
			and(
				eq(chatsGroupMembers.groupId, group.id),
				eq(chatsGroupMembers.userId, MEMBER),
			),
		);

	const outcome = await dispatchEvent(created.id, eventId);
	expect(outcome).toMatchObject({
		status: "dispatch_failed",
		error: "Only a member of its group can use this Dev in automations",
	});
	const runId = (outcome as { runId: string }).runId;
	expect(await turnsOfRun(runId)).toEqual([]);
	expect(started).toEqual([]);
	expect(
		await owner.chats.devAutomations.runs({ id: created.id }),
	).toMatchObject([
		{
			id: runId,
			status: "failed",
			error: "Only a member of its group can use this Dev in automations",
			turnId: null,
		},
	]);
});

test("a run in an organization whose Devs no longer run outside the box is rejected", async () => {
	const { dev, group } = await ownersDev();
	const created = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name: "Flag off later",
		prompt: "Run.",
		triggers: WEBHOOK,
	});
	const eventId = await webhookEvent(created.id, {});
	loopOrgs.delete(ORG);
	try {
		const outcome = await dispatchEvent(created.id, eventId);
		expect(outcome.status).toBe("dispatch_failed");
		expect(await turnsOfRun((outcome as { runId: string }).runId)).toEqual([]);
	} finally {
		loopOrgs.add(ORG);
	}
});
