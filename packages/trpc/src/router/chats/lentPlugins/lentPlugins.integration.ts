import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const published: { channel: string; type: string }[] = [];
stub(await import("../publish"), {
	publishChats: (channel: string, data: { type: string }) => {
		published.push({ channel, type: data.type });
	},
});

const { slackTriggerOptions } = await import(
	"../../integration/slack/trigger-options"
);
stub(slackTriggerOptions, {
	channels: async () => [{ id: "C1", label: "#support", botMember: true }],
	people: async () => [],
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	automations,
	automationTriggers,
	chatsAgentPlugins,
	chatsAppCalls,
	chatsMessages,
	chatsQuestions,
	chatsTurns,
	connections,
	members,
	organizations,
	pluginInstalls,
	subscriptions,
	users,
} = await import("@superset/db/schema");
const { findTriggerCandidates } = await import("@superset/db/utils");
const { and, eq, inArray, like } = await import("drizzle-orm");
const { getConnector } = await import("@superset/shared/connectors");
const { firstPartyManifest } = await import("@superset/shared/plugins");
const { chatsRouter } = await import("../chats");
const { pluginsRouter } = await import("../../plugins/plugins");
const { organizationRouter } = await import("../../organization");
const { dispatchAutomation } = await import("../../automation/dispatch");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { appCaller, lentTurnApps, recordAppCall } = await import(
	"../turns/app-access"
);
const { handleBoxRequest } = await import("../turns/box-api");
const { generateBoxKeys, signTurnToken } = await import("../turns/box-tokens");
const { stepChatActions } = await import("../turns/chat-actions");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { devAutomation } = await import("../devAutomations/store");
const { dropOtherGoogleAccounts } = await import(
	"../../integration/google/google"
);
const { upsertConnection } = await import("../../../lib/connectors/upsert");
const { lentPlugins } = await import("./lentPlugins");

type TurnDeps = import("../turns/engine").TurnDeps;

const ORG = crypto.randomUUID();
const [OWNER, PRIYA, SAM, OUTSIDER] = [
	crypto.randomUUID(),
	crypto.randomUUID(),
	crypto.randomUUID(),
	crypto.randomUUID(),
] as const;
const NAMES = { [OWNER]: "Olive", [PRIYA]: "Priya", [SAM]: "Sam" };
const PEOPLE = [OWNER, PRIYA, SAM, OUTSIDER];
const suffix = Date.now();
const keys = await generateBoxKeys();

const leaveOrganization = (userId: string) =>
	db
		.delete(members)
		.where(and(eq(members.organizationId, ORG), eq(members.userId, userId)))
		.returning({ id: members.id });

const callerFor = (userId: string) =>
	createCallerFactory(
		createTRPCRouter({
			chats: chatsRouter,
			organization: organizationRouter,
			plugins: pluginsRouter,
		}),
	)(
		createTRPCContext({
			session: {
				user: { id: userId, email: `${userId}@example.com` },
				session: { activeOrganizationId: ORG },
			} as never,
			auth: {
				api: {
					leaveOrganization: () => leaveOrganization(userId),
					removeMember: ({ body }: { body: { memberIdOrEmail: string } }) =>
						db.delete(members).where(eq(members.id, body.memberIdOrEmail)),
				},
			} as never,
			headers: new Headers(),
		}),
	);
const owner = callerFor(OWNER);
const priya = callerFor(PRIYA);
const sam = callerFor(SAM);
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

const joinOrganization = (userId: string) =>
	db.insert(members).values({
		id: crypto.randomUUID(),
		organizationId: ORG,
		userId,
		role: "member",
		createdAt: new Date(),
	});

beforeAll(async () => {
	setChatsTurnRuntime(deps);
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Lent", slug: `lent-${suffix}` });
	await db.insert(users).values(
		PEOPLE.map((id, index) => ({
			id,
			name: NAMES[id] ?? "Outsider",
			email: `lent-${index}-${suffix}@example.com`,
			organizationIds: [ORG],
		})),
	);
	for (const userId of PEOPLE) await joinOrganization(userId);
	await db.insert(subscriptions).values({
		id: crypto.randomUUID(),
		plan: "pro",
		referenceId: ORG,
		status: "active",
	});
});

beforeEach(async () => {
	published.length = 0;
	await db.delete(pluginInstalls).where(inArray(pluginInstalls.userId, PEOPLE));
	await db.delete(connections).where(eq(connections.organizationId, ORG));
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, PEOPLE));
});

const CONNECTOR: Record<string, string> = {
	gmail: "google",
	linear: "linear_mcp",
};

const disconnectAs = (connectionId: string, disconnectReason: string) =>
	db
		.update(connections)
		.set({ disconnectedAt: new Date(), disconnectReason })
		.where(eq(connections.id, connectionId));

const install = (userId: string, plugin: string) =>
	db.insert(pluginInstalls).values({
		userId,
		marketplace: "superset",
		pluginName: plugin,
		version: firstPartyManifest(plugin)?.version ?? "1.0.0",
		manifest: firstPartyManifest(plugin),
	});

/** Installs the person's plugin and connects it; returns the connection. */
async function connected(userId: string, plugin: string) {
	await install(userId, plugin);
	return account(userId, plugin);
}

async function account(userId: string, plugin: string) {
	const id = crypto.randomUUID();
	await db.insert(connections).values({
		id,
		organizationId: ORG,
		connectedByUserId: userId,
		connector: CONNECTOR[plugin] ?? plugin,
		ownerKind: "user",
		authMethod: "oauth2",
		accessToken: "none",
		externalAccountId: `A-${id}`,
		externalUserId: `U-${id}`,
		externalAccountLabel: `${NAMES[userId] ?? "Outsider"}'s account`,
	});
	return id;
}

async function groupsDev() {
	const { dev, group } = await owner.chats.createGroup({
		organizationId: ORG,
		title: "Launch",
	});
	for (const userId of [PRIYA, SAM])
		await owner.chats.addMember({ groupId: group.id, userId });
	published.length = 0;
	return { devId: dev.id, groupId: group.id };
}

async function turnOf(
	{ devId, groupId }: { devId: string; groupId: string },
	userId: string | null = SAM,
) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: devId,
			groupId,
			userId,
			startedBy: "message",
			status: "running",
			runtime: "function",
			startedAt: new Date(),
			prompt: "go",
		})
		.returning({ id: chatsTurns.id });
	if (!turn) throw new Error("no turn");
	const claims = { agentId: devId, groupId, userId, turnId: turn.id };
	const { token } = await signTurnToken(keys, {
		turnId: turn.id,
		agentId: devId,
		groupId,
	});
	return {
		claims,
		headers: new Headers({ "x-dev-turn": token, "x-dev-chat": groupId }),
	};
}

const triggersOf = (claims: Parameters<typeof stepChatActions>[0]) => {
	const { triggers } = stepChatActions(claims);
	if (!triggers) throw new Error("no triggers tool");
	return triggers;
};

const codeOf = (call: Promise<unknown>) =>
	call.then(
		() => "accepted",
		(error: { code?: string }) => error.code,
	);
const messageOf = (call: Promise<unknown>) =>
	call.then(
		() => "accepted",
		(error: Error) => error.message,
	);

/** Who the Dev acts as in the app now, or the refusal. */
const actsAs = async (
	dev: { devId: string; groupId: string },
	app: string,
): Promise<string | undefined> =>
	appCaller(keys, (await turnOf(dev)).headers, app).then(
		(caller) => caller.ownerUserId,
		(error: { code: string }) => error.code,
	);

test("a member turns on their own plugin: the Dev acts with it for everyone, and everybody sees whose it is", async () => {
	const dev = await groupsDev();
	const connectionId = await connected(PRIYA, "linear");
	expect(await actsAs(dev, "linear")).toBe("no_apps");

	const lent = {
		devId: dev.devId,
		app: "linear",
		userId: PRIYA,
		userName: "Priya",
		state: "ready" as const,
	};
	expect(
		await priya.chats.groupDevPlugins.turnOn({
			devId: dev.devId,
			app: "linear",
		}),
	).toEqual(lent);
	expect(published).toEqual([
		expect.objectContaining({ type: "dev_plugins.changed" }),
	]);
	for (const person of [owner, priya, sam])
		expect(
			await person.chats.groupDevPlugins.list({ groupId: dev.groupId }),
		).toEqual([lent]);

	const { headers } = await turnOf(dev, SAM);
	const caller = await appCaller(keys, headers, "linear");
	expect(caller).toEqual({
		agentId: dev.devId,
		organizationId: ORG,
		ownerUserId: PRIYA,
		askedByUserId: SAM,
		groupId: dev.groupId,
		app: "linear",
		connectionIds: [connectionId],
	});
	await recordAppCall(caller, { tool: "create_issue", ok: true });
	expect(
		await db
			.select({
				whose: chatsAppCalls.ownerUserId,
				asked: chatsAppCalls.askedByUserId,
				app: chatsAppCalls.app,
			})
			.from(chatsAppCalls)
			.where(eq(chatsAppCalls.agentId, dev.devId)),
	).toEqual([{ whose: PRIYA, asked: SAM, app: "linear" }]);
	expect(await actsAs(dev, "notion")).toBe("no_apps");
	expect(await actsAs(dev, "paradev")).toBe("no_apps");
	expect(
		lentTurnApps(await lentPlugins([dev.devId]), "https://app.test"),
	).toMatchObject([
		{
			plugin: "linear",
			accounts: ["Priya"],
			description: expect.stringContaining("Priya's Linear"),
		},
	]);
});

test("nobody turns on a plugin they have not connected, also when another member has it", async () => {
	const { devId } = await groupsDev();
	await connected(PRIYA, "linear");
	const turnOn = () =>
		sam.chats.groupDevPlugins.turnOn({ devId, app: "linear" });
	expect(await codeOf(turnOn())).toBe("PRECONDITION_FAILED");
	await install(SAM, "linear");
	expect(await codeOf(turnOn())).toBe("PRECONDITION_FAILED");
	expect(
		await db
			.select()
			.from(chatsAgentPlugins)
			.where(eq(chatsAgentPlugins.agentId, devId)),
	).toEqual([]);
});

test("one member for each plugin and Dev: a second one is told whose is in use", async () => {
	const { devId } = await groupsDev();
	const other = await groupsDev();
	await connected(PRIYA, "linear");
	await connected(SAM, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId, app: "linear" });
	const second = () =>
		sam.chats.groupDevPlugins.turnOn({ devId, app: "linear" });
	expect(await codeOf(second())).toBe("CONFLICT");
	expect(await messageOf(second())).toBe(
		"Priya's Linear is already in use here",
	);
	expect(
		await sam.chats.groupDevPlugins.turnOn({
			devId: other.devId,
			app: "linear",
		}),
	).toMatchObject({ userId: SAM });
});

test("that member and the group's owner turn it off, another member does not", async () => {
	const dev = await groupsDev();
	const { devId } = dev;
	await connected(PRIYA, "linear");
	const input = { devId, app: "linear" };
	await priya.chats.groupDevPlugins.turnOn(input);
	expect(await codeOf(sam.chats.groupDevPlugins.turnOff(input))).toBe(
		"FORBIDDEN",
	);
	expect(await actsAs(dev, "linear")).toBe(PRIYA);
	await owner.chats.groupDevPlugins.turnOff(input);
	expect(await actsAs(dev, "linear")).toBe("no_apps");
	await priya.chats.groupDevPlugins.turnOn(input);
	await priya.chats.groupDevPlugins.turnOff(input);
	expect(await actsAs(dev, "linear")).toBe("no_apps");
});

test("the group's owner does not turn on another member's plugin", async () => {
	const { devId } = await groupsDev();
	await connected(PRIYA, "linear");
	expect(
		await codeOf(owner.chats.groupDevPlugins.turnOn({ devId, app: "linear" })),
	).toBe("PRECONDITION_FAILED");
});

test("a person outside the group neither sees nor changes its Dev's plugins", async () => {
	const { devId, groupId } = await groupsDev();
	await connected(OUTSIDER, "linear");
	const input = { devId, app: "linear" };
	const calls = outsider.chats.groupDevPlugins;
	expect(await codeOf(calls.turnOn(input))).toBe("NOT_FOUND");
	expect(await codeOf(calls.turnOff(input))).toBe("NOT_FOUND");
	expect(await codeOf(calls.list({ groupId }))).toBe("NOT_FOUND");
});

test("a person's own Dev is not a group's: its plugins are not turned on here", async () => {
	const { dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: "Scout",
		color: "#F2B23E",
		description: "Watches things",
	});
	await connected(OWNER, "linear");
	expect(
		await codeOf(
			owner.chats.groupDevPlugins.turnOn({ devId: dev.id, app: "linear" }),
		),
	).toBe("NOT_FOUND");
});

test("a plugin turned on for one group's Dev is no other group's", async () => {
	const [dev, other] = [await groupsDev(), await groupsDev()];
	await connected(PRIYA, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	expect(await actsAs(other, "linear")).toBe("no_apps");
	expect(
		await codeOf(
			turnOf({ devId: dev.devId, groupId: other.groupId }).then(({ headers }) =>
				appCaller(keys, headers, "linear"),
			),
		),
	).toBe("forbidden");
});

test("it stops when the member leaves the group, and does not come back with them", async () => {
	const dev = await groupsDev();
	await connected(PRIYA, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	const { headers } = await turnOf(dev);
	expect((await appCaller(keys, headers, "linear")).ownerUserId).toBe(PRIYA);

	await priya.chats.removeMember({ groupId: dev.groupId, userId: PRIYA });
	expect(await codeOf(appCaller(keys, headers, "linear"))).toBe("no_apps");
	expect(published.map(({ type }) => type)).toContain("dev_plugins.changed");
	await owner.chats.addMember({ groupId: dev.groupId, userId: PRIYA });
	expect(await actsAs(dev, "linear")).toBe("no_apps");
});

test("it stops when the member leaves the organization, and does not come back with them", async () => {
	const dev = await groupsDev();
	const app = "paradev";
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app });
	const { headers } = await turnOf(dev);
	expect((await appCaller(keys, headers, app)).ownerUserId).toBe(PRIYA);

	await leaveOrganization(PRIYA);
	expect(await codeOf(appCaller(keys, headers, app))).toBe("no_apps");
	await joinOrganization(PRIYA);
	expect(await codeOf(appCaller(keys, headers, app))).toBe("no_apps");
	expect(
		await sam.chats.groupDevPlugins.turnOn({ devId: dev.devId, app }),
	).toMatchObject({ userId: SAM });
});

test("it stops when the member disconnects the plugin, and connecting again does not share it again", async () => {
	const dev = await groupsDev();
	const connectionId = await connected(PRIYA, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	const { headers } = await turnOf(dev);
	expect((await appCaller(keys, headers, "linear")).ownerUserId).toBe(PRIYA);

	await priya.plugins.connections.disconnect({ connectionId });
	expect(await codeOf(appCaller(keys, headers, "linear"))).toBe("no_apps");
	await db
		.update(connections)
		.set({ disconnectedAt: null, disconnectReason: null })
		.where(eq(connections.id, connectionId));
	expect(await codeOf(appCaller(keys, headers, "linear"))).toBe("no_apps");
});

test("each call checks the connection again, also when nothing ended the turn-on", async () => {
	const dev = await groupsDev();
	const connectionId = await connected(PRIYA, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	const { headers } = await turnOf(dev);
	await disconnectAs(connectionId, "user");
	expect(await codeOf(appCaller(keys, headers, "linear"))).toBe("no_apps");
	await db.delete(connections).where(eq(connections.id, connectionId));
	expect(await codeOf(appCaller(keys, headers, "linear"))).toBe("no_apps");
});

test("it stops when the member turns off or uninstalls the plugin for themselves", async () => {
	const dev = await groupsDev();
	const turnOn = () =>
		priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	await connected(PRIYA, "linear");
	await turnOn();
	await priya.plugins.setEnabled({ name: "linear", enabled: false });
	await priya.plugins.setEnabled({ name: "linear", enabled: true });
	expect(await actsAs(dev, "linear")).toBe("no_apps");
	await turnOn();
	expect(await actsAs(dev, "linear")).toBe(PRIYA);
	await priya.plugins.uninstall({ name: "linear" });
	expect(await actsAs(dev, "linear")).toBe("no_apps");
});

test("acting in Paradev has the same rule: the member who turned it on", async () => {
	const dev = await groupsDev();
	const input = { devId: dev.devId, app: "paradev" };
	await priya.chats.groupDevPlugins.turnOn(input);
	expect(await actsAs(dev, "paradev")).toBe(PRIYA);
	expect(await messageOf(owner.chats.groupDevPlugins.turnOn(input))).toBe(
		"Priya's Paradev is already in use here",
	);
	expect(await codeOf(sam.chats.groupDevPlugins.turnOff(input))).toBe(
		"FORBIDDEN",
	);
	expect(await actsAs(dev, "linear")).toBe("no_apps");
	await owner.chats.groupDevPlugins.turnOff(input);
	expect(await actsAs(dev, "paradev")).toBe("no_apps");
});

test("the other Devs in the chat see what the group's Dev may use, and released apps see no plugin settings", async () => {
	const dev = await groupsDev();
	await connected(PRIYA, "linear");
	for (const app of ["linear", "paradev"])
		await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app });
	const { headers } = await turnOf(dev);
	const response = await handleBoxRequest(
		{ keys, turns: deps },
		new Request("http://api.test/cli/members", { headers }),
		"/cli/members",
	);
	expect(response.status).toBe(200);
	const { devs } = (await response.json()) as { devs: { id: string }[] };
	expect(devs.find(({ id }) => id === dev.devId)).toMatchObject({
		paradevAccess: true,
		plugins: ["linear"],
	});
	const boot = await sam.chats.bootstrap({ organizationId: ORG });
	const shown = boot.devs.find(({ id }) => id === dev.devId);
	expect(shown).toMatchObject({ pluginNames: [] });
	expect(shown).not.toHaveProperty("paradevAccess");
	expect(
		await codeOf(
			owner.chats.updateDev({ devId: dev.devId, plugins: ["linear"] }),
		),
	).toBe("BAD_REQUEST");
});

test("the card to set up an app goes to the member whose access the Dev uses", async () => {
	const dev = await groupsDev();
	await connected(PRIYA, "linear");
	const { claims } = await turnOf(dev, SAM);
	const { switchOn } = stepChatActions(claims);
	if (!switchOn) throw new Error("no card");
	const gmail = { plugin: "gmail", label: "Gmail" };
	expect(await messageOf(switchOn(gmail))).toContain("No member has this app");
	await priya.chats.groupDevPlugins.turnOn({
		devId: dev.devId,
		app: "paradev",
	});
	expect(await switchOn(gmail)).toBe("posted");
	const [question] = await db
		.select()
		.from(chatsQuestions)
		.where(eq(chatsQuestions.groupId, dev.groupId));
	expect(question).toMatchObject({ forUserId: PRIYA });
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	expect(await switchOn({ plugin: "linear", label: "Linear" })).toBe("on");
});

const MAIL = {
	app: "gmail",
	event: "message.received",
	config: { from: "anyone" },
	title: "New mail",
	instructions: "Tell the chat about invoices.",
};

const GMAIL = {
	kind: "gmail" as const,
	event: "message.received" as const,
	from: { mode: "any" as const },
	to: { mode: "any" as const },
	labels: { mode: "any" as const },
};
const newMail = ({ devId, groupId }: { devId: string; groupId: string }) => ({
	devId,
	chatId: groupId,
	name: "New mail",
	prompt: MAIL.instructions,
});

const listenersOn = (connectionId: string) =>
	findTriggerCandidates({
		organizationId: ORG,
		kind: "gmail",
		ownerUserId: PRIYA,
		integrationConnectionId: connectionId,
	});

test("a trigger of the Dev listens on the member's account, whoever asks for it, and stops with it", async () => {
	const dev = await groupsDev();
	const { claims } = await turnOf(dev, SAM);
	const triggers = triggersOf(claims);
	expect(await messageOf(triggers.add(MAIL, "c1"))).toContain(
		"on the chat's Plugins page",
	);
	const connectionId = await connected(PRIYA, "gmail");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "gmail" });
	const { id } = await triggers.add(MAIL, "c2");
	const [trigger] = await db
		.select()
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, id));
	expect(trigger).toMatchObject({ kind: "gmail", connectionId });
	const matching = () => listenersOn(connectionId);
	expect(await matching()).toMatchObject([
		{ automationId: id, ownerUserId: PRIYA },
	]);

	await priya.chats.groupDevPlugins.turnOff({ devId: dev.devId, app: "gmail" });
	expect(await matching()).toEqual([]);
	expect((await devAutomation(id))?.enabled).toBe(false);
	expect(await pausedNotes(dev.groupId)).toEqual([
		{ text: expect.stringContaining("it listened on Priya's Gmail account") },
	]);
	expect(await codeOf(owner.chats.devAutomations.resume({ id }))).toBe(
		"PRECONDITION_FAILED",
	);

	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "gmail" });
	expect(await owner.chats.devAutomations.resume({ id })).toMatchObject({
		enabled: true,
	});
});

test("an account that the member connects later is not shared until they turn the plugin on again", async () => {
	const dev = await groupsDev();
	const input = { devId: dev.devId, app: "gmail" };
	const first = await connected(PRIYA, "gmail");
	await priya.chats.groupDevPlugins.turnOn(input);
	const later = await account(PRIYA, "gmail");
	const { headers, claims } = await turnOf(dev, SAM);
	const shared = async () =>
		(await appCaller(keys, headers, "gmail")).connectionIds?.toSorted();
	expect(await shared()).toEqual([first]);
	const { id } = await triggersOf(claims).add(MAIL, "c1");
	const listensOnLater = await codeOf(
		owner.chats.devAutomations.create({
			...newMail(dev),
			triggers: [{ config: GMAIL, connectionId: later }],
		}),
	);
	expect(listensOnLater).toBe("BAD_REQUEST");
	expect(await listenersOn(first)).toMatchObject([{ automationId: id }]);

	await db
		.update(automationTriggers)
		.set({ connectionId: later })
		.where(eq(automationTriggers.automationId, id));
	expect(await listenersOn(later)).toEqual([]);

	await priya.chats.groupDevPlugins.turnOn(input);
	expect(await shared()).toEqual([first, later].toSorted());
	expect(await listenersOn(later)).toMatchObject([{ automationId: id }]);
});

/** Priya lends two mail accounts, and a trigger listens on the first. */
async function twoLent() {
	const dev = await groupsDev();
	const input = { devId: dev.devId, app: "gmail" };
	const lost = await connected(PRIYA, "gmail");
	const kept = await account(PRIYA, "gmail");
	const turnOn = () => priya.chats.groupDevPlugins.turnOn(input);
	await turnOn();
	const { id } = await owner.chats.devAutomations.create({
		...newMail(dev),
		triggers: [{ config: GMAIL, connectionId: lost }],
	});
	expect(await listenersOn(lost)).toHaveLength(1);
	return {
		lost,
		kept,
		turnOn,
		comesBack: () =>
			db
				.update(connections)
				.set({ disconnectedAt: null, disconnectReason: null })
				.where(eq(connections.id, lost)),
		now: async () => ({
			shared: (await lentPlugins([dev.devId]))[0]?.connectionIds,
			isEnabled: (await devAutomation(id))?.enabled,
			notes: (await pausedNotes(dev.groupId)).length,
		}),
	};
}

test("an account that the member disconnects is not shared again when they connect it again, and its triggers pause", async () => {
	const { lost, kept, comesBack, now } = await twoLent();
	await priya.plugins.connections.disconnect({ connectionId: lost });
	await comesBack();
	expect(await now()).toEqual({ shared: [kept], isEnabled: false, notes: 1 });
});

test("turning on again shares only the accounts that are connected, and pauses the triggers on the others", async () => {
	const { lost, kept, turnOn, comesBack, now } = await twoLent();
	await disconnectAs(lost, "needs_reauth");
	await turnOn();
	await comesBack();
	expect(await now()).toEqual({ shared: [kept], isEnabled: false, notes: 1 });
});

test("another account in place of the shared one, under the same id, is not shared", async () => {
	const dev = await groupsDev();
	const connector = getConnector("tavily_mcp");
	if (!connector) throw new Error("no connector");
	await install(PRIYA, "tavily");
	const signIn = (accessToken: string) =>
		upsertConnection({
			connector,
			slug: "tavily_mcp",
			authMethod: "oauth2",
			organizationId: ORG,
			userId: PRIYA,
			tokens: {
				accessToken,
				refreshToken: null,
				expiresAt: null,
				scopes: null,
				stored: {},
				raw: {},
			},
			identity: {
				account: { id: "bearer", label: null },
				user: { id: "bearer", label: null },
			},
		});
	const first = await signIn("first");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "tavily" });
	expect(await actsAs(dev, "tavily")).toBe(PRIYA);
	expect(await signIn("second")).toMatchObject({
		connectionId: "connectionId" in first && first.connectionId,
	});
	expect(await actsAs(dev, "tavily")).toBe("no_apps");
});

test("another Google account in place of the shared one ends the turn-on and pauses its triggers, with a note", async () => {
	const dev = await groupsDev();
	const shared = await connected(PRIYA, "gmail");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "gmail" });
	const { claims } = await turnOf(dev, SAM);
	const { id } = await triggersOf(claims).add(MAIL, "c1");
	const kept = { organizationId: ORG, userId: PRIYA };
	await dropOtherGoogleAccounts({ ...kept, connectionId: shared });
	expect(await actsAs(dev, "gmail")).toBe(PRIYA);

	await dropOtherGoogleAccounts({
		...kept,
		connectionId: await account(PRIYA, "gmail"),
	});
	expect(await actsAs(dev, "gmail")).toBe("no_apps");
	expect((await devAutomation(id))?.enabled).toBe(false);
	expect(await pausedNotes(dev.groupId)).toHaveLength(1);
});

test("a trigger on the caller's own account is refused while another member's is turned on", async () => {
	const dev = await groupsDev();
	await connected(PRIYA, "gmail");
	const own = await connected(OWNER, "gmail");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "gmail" });
	const created = codeOf(
		owner.chats.devAutomations.create({
			...newMail(dev),
			triggers: [{ config: GMAIL, connectionId: own }],
		}),
	);
	expect(await created).toBe("BAD_REQUEST");
});

test("a Linear trigger stays refused: Linear's plugin is another sign-in than the one its triggers listen on", async () => {
	const dev = await groupsDev();
	await connected(PRIYA, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "linear" });
	const { claims } = await turnOf(dev, PRIYA);
	expect(
		await messageOf(
			triggersOf(claims).add(
				{ ...MAIL, app: "linear", event: "issue.created", config: {} },
				"c1",
			),
		),
	).toContain("use a member's Dev");
});

test("an event that already matched starts nothing once the member took the account back", async () => {
	const dev = await groupsDev();
	const connectionId = await connected(PRIYA, "gmail");
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "gmail" });
	const { claims } = await turnOf(dev, SAM);
	const { id } = await triggersOf(claims).add(MAIL, "c1");
	await db.delete(connections).where(eq(connections.id, connectionId));
	const [automation] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, id));
	const [trigger] = await db
		.select()
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, id));
	if (!automation || !trigger) throw new Error("no trigger");
	expect(
		await dispatchAutomation({
			automation,
			relayUrl: "",
			trigger: { triggerId: trigger.id },
		}),
	).toMatchObject({
		error: expect.stringContaining("which this Dev may not use now"),
	});
});

const pausedNotes = (groupId: string) =>
	db
		.select({ text: chatsMessages.text })
		.from(chatsMessages)
		.where(
			and(
				eq(chatsMessages.groupId, groupId),
				like(chatsMessages.text, "Paused%"),
			),
		);

test("an expired sign-in stays listed as expired, whatever the reason, until it is turned off", async () => {
	const { devId, groupId } = await groupsDev();
	const connectionId = await connected(PRIYA, "gmail");
	const linear = await connected(PRIYA, "linear");
	await priya.chats.groupDevPlugins.turnOn({ devId, app: "gmail" });
	const states = async () =>
		(await sam.chats.groupDevPlugins.list({ groupId })).map(
			({ app, state }) => [app, state],
		);
	for (const reason of ["needs_reauth", "invalid_grant", "no_refresh_token"]) {
		await disconnectAs(connectionId, reason);
		expect(await states()).toEqual([["gmail", "expired"]]);
	}
	await priya.plugins.connections.disconnect({ connectionId: linear });
	expect(await states()).toEqual([["gmail", "expired"]]);
	await owner.chats.groupDevPlugins.turnOff({ devId, app: "gmail" });
	expect(await states()).toEqual([]);
});

test("disconnecting the last working account ends it, also when another account's sign-in expired", async () => {
	const dev = await groupsDev();
	const [expires, first, last] = [
		await connected(PRIYA, "gmail"),
		await account(PRIYA, "gmail"),
		await account(PRIYA, "gmail"),
	];
	await priya.chats.groupDevPlugins.turnOn({ devId: dev.devId, app: "gmail" });
	await disconnectAs(expires, "needs_reauth");
	await priya.plugins.connections.disconnect({ connectionId: first });
	expect(await actsAs(dev, "gmail")).toBe(PRIYA);
	await priya.plugins.connections.disconnect({ connectionId: last });
	expect(await actsAs(dev, "gmail")).toBe("no_apps");
});

async function pausedBy(leaves: () => Promise<unknown>) {
	const { devId, groupId } = await groupsDev();
	await connected(PRIYA, "gmail");
	await priya.chats.groupDevPlugins.turnOn({ devId, app: "gmail" });
	const { claims } = await turnOf({ devId, groupId }, OWNER);
	const { id } = await triggersOf(claims).add(MAIL, "c1");
	await leaves();
	await joinOrganization(PRIYA);
	return {
		isEnabled: (await devAutomation(id))?.enabled,
		notes: await pausedNotes(groupId),
	};
}
const PRIYAS_PAUSED = {
	isEnabled: false,
	notes: [
		{ text: expect.stringContaining("it listened on Priya's Gmail account") },
	],
};

test("leaving the organization pauses the triggers on the member's account, with a note", async () => {
	expect(
		await pausedBy(() => priya.organization.leave({ organizationId: ORG })),
	).toEqual(PRIYAS_PAUSED);
});

test("being removed from the organization pauses the triggers on the member's account, with a note", async () => {
	await db
		.update(members)
		.set({ role: "owner" })
		.where(and(eq(members.organizationId, ORG), eq(members.userId, OWNER)));
	expect(
		await pausedBy(() =>
			owner.organization.removeMember({ organizationId: ORG, userId: PRIYA }),
		),
	).toEqual(PRIYAS_PAUSED);
});

test("turning on in place of one that no longer counts pauses the triggers on the earlier member's account", async () => {
	const { devId, groupId } = await groupsDev();
	const input = { devId, app: "gmail" };
	const connectionId = await connected(PRIYA, "gmail");
	await connected(SAM, "gmail");
	await priya.chats.groupDevPlugins.turnOn(input);
	const { claims } = await turnOf({ devId, groupId }, OWNER);
	const { id } = await triggersOf(claims).add(MAIL, "c1");
	await disconnectAs(connectionId, "user");
	expect(await sam.chats.groupDevPlugins.turnOn(input)).toMatchObject({
		userId: SAM,
	});
	expect((await devAutomation(id))?.enabled).toBe(false);
	expect(await pausedNotes(groupId)).toEqual([
		{ text: expect.stringContaining("it listened on Priya's Gmail account") },
	]);
});

test("the group's owner does not resume a trigger on an account its member took back, that member does", async () => {
	const dev = await groupsDev();
	const input = { devId: dev.devId, app: "slack" };
	await connected(PRIYA, "slack");
	await priya.chats.groupDevPlugins.turnOn(input);
	const { claims } = await turnOf(dev, PRIYA);
	const triggers = triggersOf(claims);
	const { id } = await triggers.add(
		{
			...MAIL,
			app: "slack",
			event: "message_in_channel",
			config: { channels: "#support" },
		},
		"c1",
	);
	await priya.chats.groupDevPlugins.turnOff(input);
	expect((await devAutomation(id))?.enabled).toBe(false);
	expect(await codeOf(owner.chats.devAutomations.resume({ id }))).toBe(
		"PRECONDITION_FAILED",
	);
	expect(await triggers.resume(id, "c2")).toMatchObject({ paused: false });
});
