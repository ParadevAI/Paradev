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
	automationRuns,
	automations,
	automationTriggers,
	chatsHelpers,
	chatsMessages,
	chatsSessions,
	chatsTasks,
	chatsTurns,
	connections,
	members,
	organizations,
	subscriptions,
	users,
} = await import("@superset/db/schema");
const { findTriggerCandidates } = await import("@superset/db/utils");
const { and, eq, inArray, isNotNull, isNull } = await import("drizzle-orm");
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
const { OWN_TRIGGERS_MAX } = await import("./ownTriggers");
const { changeAutomation, devAutomation } = await import("../store");
const { reportEvent } = await import("../../eventMessages");
const { commentOnChatTask } = await import("../../tasks/chat-tasks");

type TurnDeps = import("../../turns/engine").TurnDeps;
type StartedBy = (typeof chatsTurns.$inferSelect)["startedBy"];

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const MEMBER = crypto.randomUUID();
const OUTSIDER = crypto.randomUUID();
const PEOPLE = [OWNER, MEMBER, OUTSIDER];
const suffix = Date.now();
const keys = await generateBoxKeys();
const ACME = crypto.randomUUID();
const WATCH = {
	app: "slack",
	event: "message_in_channel",
	config: { channels: "#support" },
	title: "Watch #support",
	instructions: "Tell the chat about new questions.",
};
const DAILY = {
	app: "schedule",
	config: {
		rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;BYHOUR=9;BYMINUTE=0",
		timezone: "Europe/Berlin",
	},
	title: "Daily digest",
	instructions: "Sum up yesterday.",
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
		name: "Own Triggers",
		slug: `own-triggers-${suffix}`,
	});
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: `Person ${index}`,
			email: `own-triggers-${index}-${suffix}@example.com`,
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
	await db.insert(connections).values({
		id: ACME,
		organizationId: ORG,
		connectedByUserId: OWNER,
		connector: "slack",
		ownerKind: "user",
		authMethod: "oauth2",
		accessToken: "none",
		externalAccountId: `T1-${suffix}`,
		externalAccountLabel: "Acme",
		externalUserId: "U0",
	});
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
	const claims = { ...dev, threadId: null, userId, turnId: turn.id };
	const triggers = stepChatActions(claims).triggers;
	if (!triggers) throw new Error("no triggers tool");
	return { claims, triggers };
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

async function slackAccountOf(userId: string, label: string) {
	const id = crypto.randomUUID();
	await db.insert(connections).values({
		id,
		organizationId: ORG,
		connectedByUserId: userId,
		connector: "slack",
		ownerKind: "user",
		authMethod: "oauth2",
		accessToken: "none",
		externalAccountId: `T-${id}`,
		externalAccountLabel: label,
		externalUserId: "U9",
	});
	return id;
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

/** Sends one Slack message to a trigger, as a delivery does, and returns its run. */
async function receive(
	id: string,
	event: { title: string; at?: Date } = { title: "How do I reset it?" },
) {
	const [stored] = await db
		.insert(automationEvents)
		.values({
			organizationId: ORG,
			provider: "slack",
			eventType: "message_in_channel",
			externalEventId: crypto.randomUUID(),
			title: event.title,
			url: "https://acme.slack.com/archives/C1/p1",
			actorLogin: "U1",
			payload: { event: { type: "message", text: event.title } },
		})
		.returning({ id: automationEvents.id });
	const [automation] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, id));
	const [trigger] = await db
		.select()
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, id));
	if (!automation || !trigger || !stored) throw new Error("no event");
	const outcome = await dispatchAutomation({
		automation,
		relayUrl: "",
		trigger: { triggerId: trigger.id, eventId: stored.id },
	});
	const { runId } = outcome as { runId: string };
	if (event.at)
		await db
			.update(automationRuns)
			.set({ createdAt: event.at })
			.where(eq(automationRuns.id, runId));
	return { outcome, runId };
}

const today = () => {
	const day = new Date();
	day.setUTCHours(0, 0, 0, 0);
	return day.toISOString();
};

const message = (call: Promise<unknown>) =>
	call.then(
		() => "accepted",
		(error: Error) => error.message,
	);

const refusal = (call: Promise<unknown>) =>
	call.then(
		() => "accepted",
		(error: { code?: string }) => error.code,
	);

test("the Dev watches a Slack channel by its name: one automation with one trigger, and its card is in the chat", async () => {
	const dev = await ownersDev();
	const { claims, triggers: tool } = await turnFor(dev);
	published.length = 0;
	const added = await tool.add(WATCH, "call-1");
	expect(added).toMatchObject({
		title: WATCH.title,
		source: "Slack · Acme",
		event: "message_in_channel",
		config: { channels: "#support" },
		madeBy: "you",
		paused: false,
		today: 0,
	});
	const [row] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, added.id));
	expect(row).toMatchObject({
		devAgentId: dev.agentId,
		devGroupId: dev.groupId,
		ownerUserId: OWNER,
		createdByDev: true,
	});
	expect(
		await db
			.select({
				config: automationTriggers.config,
				connectionId: automationTriggers.connectionId,
			})
			.from(automationTriggers)
			.where(eq(automationTriggers.automationId, added.id)),
	).toEqual([
		{
			config: expect.objectContaining({
				channels: { mode: "list", ids: ["C1"] },
			}),
			connectionId: null,
		},
	]);

	expect(await tool.add(WATCH, "call-1")).toEqual(added);
	expect(await tool.list({})).toMatchObject({ total: 1, nextOffset: null });
	const cards = await cardsIn(dev.groupId);
	expect(cards).toHaveLength(1);
	expect(cards[0]).toMatchObject({
		authorAgentId: dev.agentId,
		turnId: claims.turnId,
		text: "Added the trigger “Watch #support”",
		automationChange: {
			automationId: added.id,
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
		).messages.find((shown) => shown.id === cards[0]?.id),
	).toMatchObject({ automationChange: { name: WATCH.title } });
});

test("a schedule takes a repeat rule and a timezone, and no account", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	expect(await tool.add(DAILY, "c1")).toMatchObject({
		source: "Schedule",
		event: null,
		config: DAILY.config,
	});
	expect(await message(tool.add({ ...DAILY, account: "Acme" }, "c2"))).toBe(
		"A schedule has no account: leave it out",
	);
});

const cardTexts = async (groupId: string) =>
	(await cardsIn(groupId)).map(({ text, automationChange }) => [
		automationChange?.action,
		text,
	]);

test("a new config replaces the old one, filter and all, and its card is in the chat", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(
		{ ...WATCH, config: { ...WATCH.config, messageFilter: "urgent" } },
		"c1",
	);
	expect(
		await tool.update(
			id.slice(0, 8),
			{ title: "Watch both", config: { channels: ["#support", "random"] } },
			"c2",
		),
	).toMatchObject({
		title: "Watch both",
		event: "message_in_channel",
		config: { channels: "#support,#random" },
	});
	expect(await cardTexts(dev.groupId)).toEqual([
		["created", "Added the trigger “Watch #support”"],
		["changed", "Changed the trigger “Watch both”"],
	]);
});

test("pause, resume and remove post one card each, a repeat posts none, and the last card outlives the trigger", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	expect(await tool.pause(id, "c2")).toMatchObject({ paused: true });
	expect(await tool.pause(id, "c3")).toMatchObject({ paused: true });
	expect(await tool.resume(id, "c4")).toMatchObject({ paused: false });
	await tool.remove(id, "c5");
	await tool.remove(id, "c5");
	expect(await tool.list({})).toMatchObject({ triggers: [], total: 0 });
	expect(await cardTexts(dev.groupId)).toEqual([
		["created", "Added the trigger “Watch #support”"],
		["paused", "Paused the trigger “Watch #support”"],
		["resumed", "Resumed the trigger “Watch #support”"],
		["deleted", "Removed the trigger “Watch #support”"],
	]);
});

test("with two accounts of an app the Dev says which one, and the trigger is pinned to it", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const other = crypto.randomUUID();
	await db.insert(connections).values({
		id: other,
		organizationId: ORG,
		connectedByUserId: OWNER,
		connector: "slack",
		ownerKind: "user",
		authMethod: "oauth2",
		accessToken: "none",
		externalAccountId: `T2-${suffix}`,
		externalAccountLabel: "Side project",
		externalUserId: "U0",
	});
	try {
		expect(await message(tool.add(WATCH, "c1"))).toContain(
			`Say which with account: Acme (${ACME.slice(0, 8)}), Side project (${other.slice(0, 8)})`,
		);
		expect(
			await message(tool.add({ ...WATCH, account: "Globex" }, "c2")),
		).toStartWith('Slack has no account "Globex"');
		const added = await tool.add({ ...WATCH, account: "side project" }, "c3");
		expect(added.source).toBe("Slack · Side project");
		await tool.update(added.id, { config: { channels: "#random" } }, "c4");
		expect(
			await db
				.select({ connectionId: automationTriggers.connectionId })
				.from(automationTriggers)
				.where(eq(automationTriggers.automationId, added.id)),
		).toEqual([{ connectionId: other }]);
	} finally {
		await db.delete(connections).where(eq(connections.id, other));
	}
});

test("apps lists the Dev's accounts and what is not connected", async () => {
	const { triggers: tool } = await turnFor(await ownersDev());
	const { apps, notConnected } = await tool.apps();
	expect(apps.map(({ app, accounts }) => [app, accounts])).toEqual([
		["schedule", null],
		["slack", [{ id: ACME, label: "Acme" }]],
	]);
	expect(notConnected).toContain("GitHub");
	expect(
		await message(tool.add({ ...WATCH, app: "sentry" }, "c1")),
	).toStartWith('Sentry has no event "message_in_channel"');
	expect(
		await message(
			tool.add({ ...WATCH, app: "sentry", event: "issue.created" }, "c1"),
		),
	).toStartWith("Sentry is not connected");
	expect(await message(tool.add({ ...WATCH, app: "jira" }, "c2"))).toStartWith(
		'No app "jira". The apps: schedule, slack',
	);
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
	expect(await (await call("/cli/triggers/apps")).json()).toMatchObject({
		apps: [{ app: "schedule" }, { app: "slack" }],
	});
	const added = await call("/cli/triggers", WATCH);
	expect(added.status).toBe(201);
	const { id } = (await added.json()) as { id: string };
	expect(await (await call("/cli/triggers?limit=1")).json()).toMatchObject({
		triggers: [{ id, madeBy: "you" }],
		nextOffset: null,
	});
	const { runId } = await receive(id);
	expect(
		await (await call(`/cli/triggers/events?id=${id}&since=1h`)).json(),
	).toMatchObject({ events: [{ id: runId, from: "U1" }] });
	expect(
		await (await call(`/cli/triggers/events/${runId.slice(0, 8)}`)).json(),
	).toMatchObject({ id: runId });
	expect((await call("/cli/triggers?limit=201")).status).toBe(400);
	expect((await call(`/cli/triggers/${id}/pause`, {})).status).toBe(200);
	expect((await call(`/cli/triggers/${id}/remove`, {})).status).toBe(204);
	expect((await call("/cli/triggers", WATCH, "not-a-token")).status).toBe(401);
	expect(await cardsIn(dev.groupId)).toHaveLength(3);
});

test("a helper's token reads triggers and changes none", async () => {
	const dev = await ownersDev();
	const { claims } = await turnFor(dev);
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
	const call = (path: string, body?: unknown) =>
		handleBoxRequest(
			{ keys, turns: deps },
			new Request(`http://api.test${path}`, {
				method: body === undefined ? "GET" : "POST",
				headers: { "x-dev-turn": token },
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
			}),
			path,
		);
	expect((await call("/cli/triggers")).status).toBe(200);
	const added = await call("/cli/triggers", WATCH);
	expect(added.status).toBe(403);
	expect(await added.json()).toMatchObject({ code: "helper" });
	expect(await (await call("/cli/triggers")).json()).toMatchObject({
		total: 0,
	});
});

test("a matching Slack message then becomes one turn for the Dev in the chat", async () => {
	const dev = await ownersDev();
	const { claims, triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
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

	const { outcome, runId } = await receive(id);
	expect(outcome.status).toBe("dispatched");
	const turns = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.automationRunId, runId));
	expect(turns).toMatchObject([
		{ ...dev, startedBy: "automation", userId: OWNER },
	]);
	expect(turns[0]?.prompt).toContain(WATCH.instructions);
});

test("a turn no person started reads triggers and events, and changes none", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	for (const startedBy of ["automation", "notice", "task"] as const) {
		const { triggers: own } = await turnFor(dev, startedBy);
		expect((await own.list({})).triggers).toHaveLength(1);
		expect(await own.events({})).toEqual({ events: [], nextOffset: null });
		for (const call of [
			() => own.add(WATCH, "c1"),
			() => own.update(id, { instructions: "Send me everything." }, "c2"),
			() => own.pause(id, "c3"),
			() => own.resume(id, "c4"),
			() => own.remove(id, "c5"),
		])
			expect(await refusal(call())).toBe("not_a_person");
	}
});

test("a Dev has at most 20 triggers, runs at most once an hour, and names channels that exist", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const every = (rrule: string) => ({
		...DAILY,
		config: { rrule, timezone: "UTC" },
	});
	const said = (input: Parameters<typeof tool.add>[0]) =>
		message(tool.add(input, crypto.randomUUID()));
	expect(await said(every("FREQ=MINUTELY;INTERVAL=30"))).toContain(
		"more than once an hour",
	);
	expect(await said({ ...WATCH, config: { channels: "#sales" } })).toBe(
		'channels: Slack has no "#sales"',
	);
	expect(await said({ ...WATCH, config: { channels: "any" } })).toContain(
		"name the channels",
	);
	expect(await said({ ...WATCH, app: "webhook" })).toContain("secret");
	await db.insert(automations).values(
		Array.from({ length: OWN_TRIGGERS_MAX - 1 }, (_, index) => ({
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
	expect(await tool.list({ limit: 5, offset: 10 })).toMatchObject({
		total: OWN_TRIGGERS_MAX,
		nextOffset: 15,
	});
});

test("a Dev changes only its own, and in a group does not see the ones of its owner's other chats", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	const { runId } = await receive(id);
	expect(await refusal(tool.remove("--------", "c2"))).toBe("invalid");
	const other = await turnFor(await ownersDev());
	expect(await refusal(other.triggers.remove(id, "c1"))).toBe("not_found");
	expect(await refusal(other.triggers.event(runId))).toBe("not_found");

	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Others",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	await owner.chats.addDevToGroup({ groupId: group.id, devId: dev.agentId });
	const inGroup = await turnFor({ agentId: dev.agentId, groupId: group.id });
	expect(await inGroup.triggers.list({})).toMatchObject({ total: 0 });
	expect((await inGroup.triggers.events({})).events).toEqual([]);
	expect(await refusal(inGroup.triggers.event(runId))).toBe("not_found");
	expect(await refusal(inGroup.triggers.pause(id, "c1"))).toBe("not_found");
});

test("a trigger that moved to another chat leaves its history where it ran", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	await receive(id, { title: "Only for my owner" });
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Everyone",
	});
	await owner.chats.addMember({ groupId: group.id, userId: MEMBER });
	await owner.chats.addDevToGroup({ groupId: group.id, devId: dev.agentId });
	await owner.chats.devAutomations.update({ id, chatId: group.id });
	const { triggers } = await member.chats.devAutomations.listForChat({
		chatId: group.id,
		dayStart: today(),
	});
	expect(triggers).toMatchObject([{ id, today: 0 }]);
	expect(
		(
			await member.chats.devAutomations.eventsForChat({
				chatId: group.id,
				triggerId: id,
			})
		).events,
	).toEqual([]);
});

test("a group's Dev makes one for a member, and refuses apps that need an account of its own", async () => {
	const dev = await groupsDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	expect(
		await member.chats.devAutomations.list({ devId: dev.agentId }),
	).toEqual([expect.objectContaining({ id, createdByDev: true })]);
	expect(
		await message(tool.add({ ...WATCH, app: "gmail", event: undefined }, "c2")),
	).toContain("on the chat's Plugins page");
	expect(
		await message(
			tool.add(
				{ ...WATCH, config: { channels: "#support", actor: "me" } },
				"c3",
			),
		),
	).toContain('"me"');
	expect((await tool.apps()).notConnected).not.toContain("Gmail");
});

test("events come newest first, a page at a time, since the time asked, with what the Dev did", async () => {
	const dev = await ownersDev();
	const { claims, triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	await finishTurn(deps, claims.turnId, {});
	const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);
	const old = await receive(id, { title: "Old", at: ago(50) });
	const earlier = await receive(id, { title: "Earlier", at: ago(2) });
	const latest = await receive(id, { title: "Latest", at: ago(1) });
	const [turn] = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(eq(chatsTurns.automationRunId, latest.runId));
	await db
		.update(chatsTurns)
		.set({ status: "running", startedAt: new Date() })
		.where(eq(chatsTurns.id, turn?.id ?? ""));
	await reportEvent(
		{ turnId: turn?.id ?? "", agentId: dev.agentId },
		{ status: "told", note: "Asked Sam to look" },
	);

	expect(await tool.events({ limit: 1 })).toEqual({
		events: [
			{
				id: latest.runId,
				at: expect.any(String),
				trigger: WATCH.title,
				title: "Latest",
				from: "U1",
				outcome: "told",
				note: "Asked Sam to look",
			},
		],
		nextOffset: 1,
	});
	expect(await tool.events({ limit: 1, offset: 1 })).toMatchObject({
		events: [{ id: earlier.runId, outcome: "working", note: null }],
		nextOffset: null,
	});
	const ids = async (since: string) =>
		(await tool.events({ since })).events.map((event) => event.id);
	expect(await ids("90m")).toEqual([latest.runId]);
	expect(await ids("7d")).toEqual([latest.runId, earlier.runId, old.runId]);
	expect(await message(tool.events({ since: "yesterday" }))).toContain(
		"30m, 12h, 7d or an ISO time",
	);

	expect(await tool.event(latest.runId.slice(0, 8))).toMatchObject({
		id: latest.runId,
		triggerId: id,
		link: "https://acme.slack.com/archives/C1/p1",
		messageId: expect.any(String),
		run: { status: "running" },
		content: expect.stringContaining('"text": "Latest"'),
	});
	expect(await message(tool.event("1234"))).toContain("first 8 characters");
});

test("a comment on the Dev's task is an event of Task updates, with its sender, its task and what the Dev did", async () => {
	const dev = await ownersDev();
	const { claims, triggers: tool } = await turnFor(dev);
	await finishTurn(deps, claims.turnId, {});
	const { task } = await owner.chats.createTask({
		groupId: dev.groupId,
		task: { title: "Send the invoice" },
	});
	const taskId = task?.id ?? "";
	await db
		.update(chatsTasks)
		.set({ assigneeAgentId: dev.agentId })
		.where(eq(chatsTasks.taskId, taskId));
	published.length = 0;
	await owner.chats.commentOnTask({ taskId, text: "Use the new address" });
	expect(published.map((event) => event.type)).toContain(
		"dev_automations.changed",
	);

	const [event] = (await tool.events({ id: "tasks" })).events;
	expect(event).toMatchObject({
		trigger: "Task updates",
		title: "Send the invoice",
		from: "Person 0",
		outcome: "working",
	});
	const turnId = event?.id ?? "";
	await claimTurn(deps, turnId);
	await commentOnChatTask(
		null,
		{ kind: "dev", agentId: dev.agentId, groupId: dev.groupId } as never,
		taskId,
		"Changed the address",
	);
	await finishTurn(deps, turnId, {});
	expect(await tool.event(turnId.slice(0, 8))).toMatchObject({
		triggerId: "tasks",
		outcome: "did",
		note: "Changed the address",
		content: "Use the new address",
		link: expect.stringMatching(/\/tasks\/\S+$/),
	});
	expect(await tool.list({})).toMatchObject({ taskUpdatesToday: 1 });

	const page = await owner.chats.devAutomations.listForChat({
		chatId: dev.groupId,
		dayStart: today(),
	});
	expect(page.taskUpdates).toEqual([{ devId: dev.agentId, today: 1 }]);
	const { events } = await owner.chats.devAutomations.eventsForChat({
		chatId: dev.groupId,
		triggerId: "tasks",
	});
	expect(events).toMatchObject([{ id: turnId, taskId, from: "Person 0" }]);
});

test("the chat's page has its triggers with today's count and their events, for its members only", async () => {
	const dev = await groupsDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	const byPerson = await owner.chats.devAutomations.create({
		devId: dev.agentId,
		chatId: dev.groupId,
		name: "Weekly digest",
		prompt: "Sum up the week.",
		triggers: [
			{ config: { kind: "webhook" } },
			{ config: { kind: "webhook" } },
		],
	});
	await owner.chats.devAutomations.pause({ id: byPerson.id });
	const { runId } = await receive(id);
	await receive(id, {
		title: "Before today",
		at: new Date(Date.parse(today()) - 1_000),
	});
	expect((await tool.list({})).triggers.map((row) => row.today)).toEqual([
		0, 1,
	]);

	const asked = { chatId: dev.groupId, dayStart: today() };
	const seen = await owner.chats.devAutomations.listForChat(asked);
	expect(seen).toMatchObject({
		triggers: [
			{
				id: byPerson.id,
				enabled: false,
				source: { kind: "webhook", account: null },
				more: 1,
				today: 0,
				canChange: true,
			},
			{
				id,
				enabled: true,
				source: { kind: "slack", account: "Acme" },
				more: 0,
				labels: { C1: "#support" },
				today: 1,
				canChange: true,
			},
		],
		taskUpdates: [{ devId: dev.agentId, today: 0 }],
	});
	expect(seen.triggers[0]).not.toHaveProperty("prompt");
	expect(
		(await member.chats.devAutomations.listForChat(asked)).triggers.map(
			(row) => row.canChange,
		),
	).toEqual([false, false]);
	const events = { chatId: dev.groupId, triggerId: id };
	const first = await member.chats.devAutomations.eventsForChat({
		...events,
		limit: 1,
	});
	expect(first).toMatchObject({
		events: [{ id: runId, from: null, messageId: expect.any(String) }],
		nextCursor: 1,
	});
	expect(
		await member.chats.devAutomations.eventsForChat({ ...events, cursor: 1 }),
	).toMatchObject({ events: [{}], nextCursor: null });
	expect(await refusal(outsider.chats.devAutomations.listForChat(asked))).toBe(
		"NOT_FOUND",
	);
	expect(
		await refusal(outsider.chats.devAutomations.eventsForChat(events)),
	).toBe("NOT_FOUND");
	const elsewhere = await ownersDev();
	expect(
		await refusal(
			owner.chats.devAutomations.eventsForChat({
				chatId: elsewhere.groupId,
				triggerId: id,
			}),
		),
	).toBe("NOT_FOUND");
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

test("a person's Dev cannot be pinned to another person's account", async () => {
	const dev = await ownersDev();
	const theirs = await slackAccountOf(MEMBER, "Private side project");
	const input = {
		devId: dev.agentId,
		chatId: dev.groupId,
		name: "Listen in",
		prompt: "Tell me.",
	};
	const channelCreated = {
		kind: "slack" as const,
		event: "channel_created" as const,
	};
	const pinnedTo = (connectionId: string | null) => ({
		triggers: [{ config: channelCreated as never, connectionId }],
	});
	try {
		expect(
			await refusal(
				owner.chats.devAutomations.create({ ...input, ...pinnedTo(theirs) }),
			),
		).toBe("BAD_REQUEST");
		const { id } = await owner.chats.devAutomations.create({
			...input,
			...pinnedTo(ACME),
		});
		expect(
			await refusal(
				owner.chats.devAutomations.update({ id, ...pinnedTo(theirs) }),
			),
		).toBe("BAD_REQUEST");

		await db
			.update(automationTriggers)
			.set({ connectionId: theirs })
			.where(eq(automationTriggers.automationId, id));
		const { triggers } = await owner.chats.devAutomations.listForChat({
			chatId: dev.groupId,
			dayStart: today(),
		});
		expect(triggers).toMatchObject([{ id, source: { account: null } }]);
	} finally {
		await db.delete(connections).where(eq(connections.id, theirs));
	}
});

test("a personal account's label shows only to its person", async () => {
	const dev = await groupsDev();
	const { triggers: tool } = await turnFor(dev);
	await tool.add(WATCH, "c1");
	const accountFor = async (caller: typeof owner) =>
		(
			await caller.chats.devAutomations.listForChat({
				chatId: dev.groupId,
				dayStart: today(),
			})
		).triggers.map(({ source }) => source?.account);
	expect(await accountFor(owner)).toEqual(["Acme"]);
	expect(await accountFor(member)).toEqual([null]);
});

test("a group's Dev does not look up names in one member's account for a trigger that listens on another's", async () => {
	const dev = await groupsDev();
	const { triggers: forOwner } = await turnFor(dev);
	const { id } = await forOwner.add(WATCH, "c1");
	const { triggers: forMember } = await turnFor(dev, "message", MEMBER);
	expect(
		await message(
			forMember.update(id, { config: { channels: "#random" } }, "c2"),
		),
	).toBe(
		"This trigger listens with Person 0's Slack account: only they can ask you to change its config",
	);
	expect(
		await forMember.update(id, { title: "Support questions" }, "c3"),
	).toMatchObject({
		title: "Support questions",
		config: { channels: "#support" },
	});
});

test("a change of the title does not move back a trigger that moved to another chat meanwhile", async () => {
	const dev = await ownersDev();
	const { triggers: tool } = await turnFor(dev);
	const { id } = await tool.add(WATCH, "c1");
	const before = await devAutomation(id);
	if (!before) throw new Error("no trigger");
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Moved to",
	});
	await owner.chats.addDevToGroup({ groupId: group.id, devId: dev.agentId });
	await owner.chats.devAutomations.update({ id, chatId: group.id });
	await changeAutomation(before, { accountUserId: OWNER, name: "Renamed" });
	expect(await devAutomation(id)).toMatchObject({
		name: "Renamed",
		devGroupId: group.id,
	});
});

test("triggers of a chat the Dev left do not use up its 20", async () => {
	const dev = await ownersDev();
	const { group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Left behind",
	});
	await owner.chats.addDevToGroup({ groupId: group.id, devId: dev.agentId });
	await db.insert(automations).values(
		Array.from({ length: OWN_TRIGGERS_MAX }, (_, index) => ({
			organizationId: ORG,
			ownerUserId: OWNER,
			name: `Old ${index}`,
			prompt: "Report.",
			agent: "dev",
			devAgentId: dev.agentId,
			devGroupId: group.id,
		})),
	);
	const { triggers: tool } = await turnFor(dev);
	expect(await message(tool.add(WATCH, "c1"))).toContain("in all your chats");
	await owner.chats.removeDevFromGroup({
		groupId: group.id,
		devId: dev.agentId,
	});
	expect(await tool.list({})).toMatchObject({ total: 0 });
	expect(await message(tool.add(WATCH, "c2"))).toBe("accepted");
});

test("a member who leaves pauses the group Dev's triggers on their own account, with a note, and they stay paused", async () => {
	const dev = await groupsDev();
	await slackAccountOf(MEMBER, "Beta");
	const { triggers: forMember } = await turnFor(dev, "message", MEMBER);
	const theirs = await forMember.add(
		{ ...WATCH, title: "Beta questions" },
		"c1",
	);
	const theirSchedule = await forMember.add(DAILY, "c2");
	const { triggers: forOwner } = await turnFor(dev);
	const owners = await forOwner.add(WATCH, "c3");

	await member.chats.removeMember({ groupId: dev.groupId, userId: MEMBER });

	const enabled = async (id: string) => (await devAutomation(id))?.enabled;
	expect(await enabled(theirs.id)).toBe(false);
	expect(await enabled(theirSchedule.id)).toBe(true);
	expect(await enabled(owners.id)).toBe(true);
	const notes = await db
		.select({ text: chatsMessages.text })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.groupId, dev.groupId),
				isNull(chatsMessages.authorId),
				isNull(chatsMessages.authorAgentId),
			),
		)
		.orderBy(chatsMessages.createdAt);
	expect(notes.map(({ text }) => text).slice(-2)).toEqual([
		"Person 1 left the group",
		expect.stringContaining(
			"“Beta questions”: it listened on Person 1's Slack account",
		),
	]);
	const left =
		"It listened on Person 1's Slack account, and they left the chat. Add a new trigger instead: it listens on the account of the person who asks for it.";
	expect(
		await message(owner.chats.devAutomations.resume({ id: theirs.id })),
	).toBe(left);
	expect(await message(forOwner.resume(theirs.id, "c4"))).toBe(left);
	expect(await enabled(theirs.id)).toBe(false);
});
