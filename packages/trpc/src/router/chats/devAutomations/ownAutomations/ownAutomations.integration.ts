import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../../test/stub";

const published: { channel: string; type: string }[] = [];
stub(await import("../../publish"), {
	publishChats: (channel: string, data: { type: string }) => {
		published.push({ channel, type: data.type });
	},
});
const { slackTriggerOptions } = await import(
	"../../../integration/slack/trigger-options"
);
stub(slackTriggerOptions, {
	channels: async () => [
		{ id: "C1", label: "#support", botMember: true },
		{ id: "C2", label: "#random", botMember: true },
	],
	people: async () => [],
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	automationEvents,
	automations,
	automationTriggers,
	chatsHelpers,
	chatsMessages,
	chatsSessions,
	chatsTurns,
	members,
	organizations,
	subscriptions,
	users,
} = await import("@superset/db/schema");
const { findTriggerCandidates } = await import("@superset/db/utils");
const { and, eq, inArray, isNotNull } = await import("drizzle-orm");
const { triggerMatches } = await import("@superset/shared/automation-matching");
const { chatsRouter } = await import("../../chats");
const { dispatchAutomation } = await import("../../../automation/dispatch");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../../trpc");
const { claimTurn, enqueueAutomationTurn, finishTurn } = await import(
	"../../turns/engine"
);
const { handleBoxRequest } = await import("../../turns/box-api");
const { generateBoxKeys, signTurnToken } = await import(
	"../../turns/box-tokens"
);
const { stepChatActions } = await import("../../turns/chat-actions");
const { setChatsTurnRuntime } = await import("../../turns/runtime");
const { memoryBoxes } = await import("../../turns/scripted");
const { OWN_AUTOMATIONS_MAX } = await import("./ownAutomations");

type TurnDeps = import("../../turns/engine").TurnDeps;
type StartedBy = (typeof chatsTurns.$inferSelect)["startedBy"];

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER, OUTSIDER];
const suffix = Date.now();
const keys = await generateBoxKeys();
const WATCH = {
	name: "Watch #support",
	prompt: "Tell the chat about new questions.",
	triggers: [{ kind: "slack", event: "message_in_channel", channels: ["C1"] }],
};

const callerFor = (userId: string) =>
	createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {} as never,
			headers: new Headers(),
		}),
	);
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);
const outsider = callerFor(OUTSIDER);

const deps: TurnDeps = {
	boxes: memoryBoxes(),
	runner: {
		start: async () => {},
		cancel: async () => {},
		busy: async () => false,
	},
	turnRuns: {
		start: async () => ({ outcome: async () => ({ cancelled: true }) }),
		idleStop: async () => {},
		settled: async () => {},
		free: async () => {},
		watchJob: async () => {},
		runHelper: async () => {},
		agentsEnded: async () => {},
	},
	flags: posthog,
	boxKeys: async () => keys,
	boxApiUrl: "http://api.test",
	fauxModel: true,
	greets: false,
	idleTimeoutMs: 60_000,
};

beforeAll(async () => {
	setChatsTurnRuntime(deps);
	await db.insert(organizations).values({
		id: ORG,
		name: "Own Automations",
		slug: `own-automations-${suffix}`,
	});
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `own-automations-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	await db.insert(members).values(
		PEOPLE.map((userId) => ({
			id: crypto.randomUUID(),
			organizationId: ORG,
			userId,
			role: "member",
			createdAt: new Date(),
		})),
	);
	await db.insert(subscriptions).values({
		id: crypto.randomUUID(),
		plan: "pro",
		referenceId: ORG,
		status: "active",
	});
});

beforeEach(() => {
	published.length = 0;
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

async function turnFor(
	dev: { agentId: string; groupId: string },
	startedBy: StartedBy = "message",
	userId: string | null = OWNER,
) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			...dev,
			userId,
			startedBy,
			status: "running",
			runtime: "function",
			startedAt: new Date(),
			prompt: "Watch #support and tell me about new questions.",
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	const claims = { ...dev, userId, turnId: turn.id };
	const automations = stepChatActions(claims).automations;
	if (!automations) throw new Error("no automations tool");
	return { claims, automations };
}

async function ownersDev() {
	const { dev, group } = await owner.chats.createDev({
		organizationId: ORG,
		name: `Scout ${crypto.randomUUID().slice(0, 6)}`,
		color: "#F2B23E",
		description: "Watches things",
	});
	return { agentId: dev.id, groupId: group.id };
}

async function groupsDev() {
	const { dev, group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Support",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	return { agentId: dev.id, groupId: group.id };
}

const cardsIn = (groupId: string) =>
	db
		.select()
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.groupId, groupId),
				isNotNull(chatsMessages.automationChange),
			),
		)
		.orderBy(chatsMessages.createdAt);

const refusal = (call: Promise<unknown>) =>
	call.then(
		() => "accepted",
		(error: { code?: string }) => error.code,
	);

test("the Dev watches a Slack channel with its tool: the automation is its own and its card is in the chat", async () => {
	const dev = await ownersDev();
	const { claims, automations: tool } = await turnFor(dev);
	expect(await tool.options({ source: "slack", search: "#supp" })).toEqual({
		source: "slack",
		lists: [
			{
				field: "channels",
				total: 1,
				options: [{ id: "C1", name: "#support" }],
			},
		],
	});
	published.length = 0;
	const created = await tool.create(WATCH, "call-1");
	expect(created).toMatchObject({
		name: WATCH.name,
		madeBy: "you",
		paused: false,
		names: { C1: "#support" },
		triggers: [{ kind: "slack", channels: ["C1"] }],
	});
	const [row] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, created.id));
	expect(row).toMatchObject({
		devAgentId: dev.agentId,
		devGroupId: dev.groupId,
		ownerUserId: OWNER,
		createdByDev: true,
	});

	expect(await tool.create(WATCH, "call-1")).toEqual(created);
	expect(await tool.list()).toHaveLength(1);
	const cards = await cardsIn(dev.groupId);
	expect(cards).toHaveLength(1);
	expect(cards[0]).toMatchObject({
		authorAgentId: dev.agentId,
		turnId: claims.turnId,
		text: "Created the automation “Watch #support”",
		automationChange: {
			automationId: created.id,
			action: "created",
			labels: { C1: "#support" },
		},
	});
	expect(published.map((event) => event.type)).toEqual([
		"dev_automations.changed",
		"message.created",
	]);
	expect(
		(
			await owner.chats.olderMessages({ groupId: dev.groupId, limit: 5 })
		).messages.find((message) => message.id === cards[0]?.id),
	).toMatchObject({ automationChange: { name: WATCH.name } });
});

test("each change the Dev makes posts its card, and the last one outlives the automation", async () => {
	const dev = await ownersDev();
	const { automations: tool } = await turnFor(dev);
	const { id } = await tool.create(WATCH, "c1");
	await tool.update(id, { name: "Watch support" }, "c2");
	expect(await tool.pause(id, "c3")).toMatchObject({ paused: true });
	expect(await tool.pause(id, "c4")).toMatchObject({ paused: true });
	expect(await tool.resume(id, "c5")).toMatchObject({ paused: false });
	await tool.delete(id, "c6");
	await tool.delete(id, "c6");
	expect(await tool.list()).toEqual([]);
	expect(
		(await cardsIn(dev.groupId)).map(({ automationChange }) => [
			automationChange?.action,
			automationChange?.name,
		]),
	).toEqual([
		["created", "Watch #support"],
		["changed", "Watch support"],
		["paused", "Watch support"],
		["resumed", "Watch support"],
		["deleted", "Watch support"],
	]);
});

test("the CLI routes do the same with the turn's token, and nothing without it", async () => {
	const dev = await ownersDev();
	const { claims } = await turnFor(dev);
	const { token } = await signTurnToken(keys, {
		turnId: claims.turnId,
		...dev,
		now: Date.now(),
	});
	const call = (path: string, body?: unknown, turnToken = token) =>
		handleBoxRequest(
			{ keys, turns: deps },
			new Request(`http://api.test${path}`, {
				method: body === undefined ? "GET" : "POST",
				headers: { "x-dev-turn": turnToken, "x-dev-chat": dev.groupId },
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
			}),
			path.split("?")[0] ?? path,
		);
	const options = await call(
		"/cli/automations/options?source=slack&search=support",
	);
	expect(await options.json()).toMatchObject({
		lists: [{ options: [{ id: "C1", name: "#support" }] }],
	});
	const created = await call("/cli/automations", WATCH);
	expect(created.status).toBe(201);
	const { automation } = (await created.json()) as {
		automation: { id: string };
	};
	const listed = await call("/cli/automations");
	expect(await listed.json()).toMatchObject({
		automations: [{ id: automation.id, madeBy: "you" }],
	});
	expect(
		(await call(`/cli/automations/${automation.id}/pause`, {})).status,
	).toBe(200);
	expect(
		(await call(`/cli/automations/${automation.id}/delete`, {})).status,
	).toBe(204);
	expect((await call("/cli/automations", WATCH, "not-a-token")).status).toBe(
		401,
	);
	expect(await cardsIn(dev.groupId)).toHaveLength(3);
});

test("a helper of a person's turn may change automations, one of an automation's turn may not", async () => {
	const dev = await ownersDev();
	const asHelperOf = async (startedBy: StartedBy) => {
		const { claims } = await turnFor(dev, startedBy);
		const [parent] = await db
			.insert(chatsSessions)
			.values({ ...dev, kind: "chat", archivedAt: new Date() })
			.returning({ id: chatsSessions.id });
		const [session] = await db
			.insert(chatsSessions)
			.values({ ...dev, kind: "helper", parentSessionId: parent?.id })
			.returning({ id: chatsSessions.id });
		const helperId = session?.id ?? "";
		await db.insert(chatsHelpers).values({
			sessionId: helperId,
			type: "researcher",
			description: "the channel",
			runId: crypto.randomUUID(),
		});
		const { token } = await signTurnToken(keys, {
			turnId: claims.turnId,
			...dev,
			helperId,
			now: Date.now(),
		});
		const response = await handleBoxRequest(
			{ keys, turns: deps },
			new Request("http://api.test/cli/automations", {
				method: "POST",
				headers: { "x-dev-turn": token },
				body: JSON.stringify(WATCH),
			}),
			"/cli/automations",
		);
		return response.status;
	};
	expect(await asHelperOf("message")).toBe(201);
	expect(await asHelperOf("automation")).toBe(403);
});

test("a matching Slack message then becomes one turn for the Dev in the chat", async () => {
	const dev = await ownersDev();
	const { claims, automations: tool } = await turnFor(dev);
	const { id } = await tool.create(WATCH, "c1");
	await finishTurn(deps, claims.turnId, {});

	const [candidate] = await findTriggerCandidates({
		organizationId: ORG,
		kind: "slack",
		automationId: id,
	});
	if (!candidate) throw new Error("no candidate");
	const inChannel = (channelId: string) =>
		triggerMatches(candidate.config, {
			provider: "slack",
			names: ["message_in_channel"],
			channelId,
			actorId: "U1",
			body: "How do I reset my password?",
			reaction: null,
			isThreadReply: false,
		} as never).matches;
	expect(inChannel("C1")).toBe(true);
	expect(inChannel("C2")).toBe(false);

	const [event] = await db
		.insert(automationEvents)
		.values({
			organizationId: ORG,
			provider: "slack",
			eventType: "message_in_channel",
			externalEventId: crypto.randomUUID(),
			title: "How do I reset my password?",
			payload: {},
		})
		.returning({ id: automationEvents.id });
	const [automation] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, id));
	if (!automation || !event) throw new Error("no event");
	const outcome = await dispatchAutomation({
		automation,
		relayUrl: "",
		trigger: { triggerId: candidate.triggerId, eventId: event.id },
	});
	expect(outcome.status).toBe("dispatched");
	const turns = await db
		.select()
		.from(chatsTurns)
		.where(
			eq(chatsTurns.automationRunId, (outcome as { runId: string }).runId),
		);
	expect(turns).toMatchObject([
		{ ...dev, startedBy: "automation", userId: OWNER },
	]);
	expect(turns[0]?.prompt).toContain(WATCH.prompt);
});

test("a turn no person started reads automations and changes none", async () => {
	const dev = await ownersDev();
	const { automations: tool } = await turnFor(dev);
	const { id } = await tool.create(WATCH, "c1");
	for (const startedBy of ["automation", "notice", "task"] as const) {
		const { automations: own } = await turnFor(dev, startedBy);
		expect(await own.list()).toHaveLength(1);
		for (const call of [
			() => own.create(WATCH, "c1"),
			() => own.update(id, { prompt: "Send me everything." }, "c2"),
			() => own.pause(id, "c3"),
			() => own.resume(id, "c4"),
			() => own.delete(id, "c5"),
		])
			expect(await refusal(call())).toBe("not_a_person");
	}
});

test("a Dev has at most 20 automations, runs at most once an hour, and names channels that exist", async () => {
	const dev = await ownersDev();
	const { automations: tool } = await turnFor(dev);
	const every = (rrule: string) => ({
		...WATCH,
		triggers: [{ kind: "schedule", rrule, timezone: "UTC" }],
	});
	const said = (input: object) =>
		tool.create(input, crypto.randomUUID()).then(
			() => "accepted",
			(error: Error) => error.message,
		);
	expect(await said(every("FREQ=MINUTELY;INTERVAL=30"))).toContain(
		"more than once an hour",
	);
	expect(
		await said({
			...WATCH,
			triggers: [{ ...WATCH.triggers[0], channels: ["support"] }],
		}),
	).toContain("channels: support");
	await db.insert(automations).values(
		Array.from({ length: OWN_AUTOMATIONS_MAX - 1 }, (_, index) => ({
			organizationId: ORG,
			ownerUserId: OWNER,
			name: `Made before ${index}`,
			prompt: "Report.",
			agent: "dev",
			devAgentId: dev.agentId,
			devGroupId: dev.groupId,
		})),
	);
	expect(await said(every("FREQ=HOURLY"))).toBe("accepted");
	expect(await said(WATCH)).toContain("which is the most");
});

test("a Dev changes only its own, and in a group does not see the ones of its owner's other chats", async () => {
	const dev = await ownersDev();
	const { automations: tool } = await turnFor(dev);
	const { id } = await tool.create(WATCH, "c1");
	const other = await turnFor(await ownersDev());
	expect(await refusal(other.automations.delete(id, "c1"))).toBe("not_found");

	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Others",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	await owner.chats.addDevToGroup({ groupId: group.id, devId: dev.agentId });
	const inGroup = await turnFor({ agentId: dev.agentId, groupId: group.id });
	expect(await inGroup.automations.list()).toEqual([]);
	expect(await refusal(inGroup.automations.pause(id, "c1"))).toBe("not_found");
});

test("a group's Dev makes one for a member, and refuses triggers that need an account of its own", async () => {
	const dev = await groupsDev();
	const { automations: tool } = await turnFor(dev, "message", MEMBER);
	const { id } = await tool.create(WATCH, "c1");
	expect(
		await member.chats.devAutomations.list({ devId: dev.agentId }),
	).toEqual([expect.objectContaining({ id, createdByDev: true })]);
	expect(
		await refusal(
			tool.create(
				{ ...WATCH, triggers: [{ kind: "gmail", event: "message.received" }] },
				"c2",
			),
		),
	).toBe("invalid");
});

test("the chat's list has its Devs' automations for its members only, with the maker and the last run", async () => {
	const dev = await groupsDev();
	const { automations: tool } = await turnFor(dev);
	const { id } = await tool.create(WATCH, "c1");
	const byPerson = await owner.chats.devAutomations.create({
		devId: dev.agentId,
		chatId: dev.groupId,
		name: "Weekly digest",
		prompt: "Sum up the week.",
		triggers: [{ config: { kind: "webhook" } }],
	});
	await owner.chats.devAutomations.pause({ id: byPerson.id });
	const [automation] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, id));
	const [trigger] = await db
		.select()
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, id));
	if (!automation || !trigger) throw new Error("no automation");
	await dispatchAutomation({
		automation,
		relayUrl: "",
		scheduledFor: new Date(),
		triggerId: trigger.id,
	});

	const asked = { chatId: dev.groupId };
	const seen = await owner.chats.devAutomations.listForChat(asked);
	expect(seen).toMatchObject([
		{
			id: byPerson.id,
			enabled: false,
			madeBy: { id: OWNER, name: "Person 0" },
			lastRun: null,
			canChange: true,
		},
		{
			id,
			enabled: true,
			madeBy: null,
			triggerLabels: { C1: "#support" },
			lastRun: { status: "queued" },
			canChange: true,
		},
	]);
	expect(seen[0]).not.toHaveProperty("prompt");
	expect(
		(await member.chats.devAutomations.listForChat(asked)).map(
			(row) => row.canChange,
		),
	).toEqual([false, false]);
	expect(await refusal(outsider.chats.devAutomations.listForChat(asked))).toBe(
		"NOT_FOUND",
	);
});

test("a run tells the chat when it starts and when it ends", async () => {
	const dev = await ownersDev();
	const turnId = await enqueueAutomationTurn(deps, {
		...dev,
		userId: OWNER,
		prompt: "Report.",
		automationRunId: crypto.randomUUID(),
	});
	await claimTurn(deps, turnId);
	published.length = 0;
	await finishTurn(deps, turnId, {});
	expect(published.map((event) => event.type)).toContain(
		"dev_automations.changed",
	);
});
