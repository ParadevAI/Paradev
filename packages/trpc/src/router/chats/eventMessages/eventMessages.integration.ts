import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { stub } from "../../../../test/stub";

const published: { channel: string; data: Record<string, unknown> }[] = [];
let failsOn: string | null = null;
stub(await import("../publish"), {
	publishChats: (channel: string, data: Record<string, unknown>) => {
		if (data.type === failsOn) throw new Error("realtime is down");
		published.push({ channel, data });
	},
});

const { db } = await import("@superset/db/client");
const { posthog } = await import("../../../lib/analytics");
stub(posthog, {
	isFeatureEnabled: () => Promise.resolve(true),
});
const {
	automationEvents,
	automationRuns,
	automationTriggers,
	automations,
	chatsMessages,
	chatsTurns,
	members,
	organizations,
	subscriptions,
	users,
} = await import("@superset/db/schema");
const { eq, inArray } = await import("drizzle-orm");
const { chatsRouter } = await import("../chats");
const { dispatchAutomation } = await import("../../automation/dispatch");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../trpc");
const { claimTurn, finishTurn, postDevMessage, settleFunctionTurn } =
	await import("../turns/engine");
const { stepChatActions } = await import("../turns/chat-actions");
const { setChatsTurnRuntime } = await import("../turns/runtime");
const { memoryBoxes } = await import("../turns/scripted");
const { generateBoxKeys } = await import("../turns/box-tokens");
const { reportEvent, NOT_AN_EVENT_TURN } = await import("./eventMessages");
const keys = generateBoxKeys();

type TurnDeps = import("../turns/engine").TurnDeps;

/** What was sent, also what was sent inside a thread's event. */
const sentOf = (type: string) =>
	published
		.map(({ data }) =>
			data.type === "thread.event"
				? (data.event as Record<string, unknown>)
				: data,
		)
		.filter((data) => data.type === type);

const ORG = crypto.randomUUID();
const OWNER = crypto.randomUUID();
const suffix = Date.now();

const owner = createCallerFactory(createTRPCRouter({ chats: chatsRouter }))(
	createTRPCContext({
		session: {
			user: { id: OWNER, email: `${OWNER}@example.com` },
			session: { activeOrganizationId: ORG },
		} as never,
		auth: {} as never,
		headers: new Headers(),
	}),
);

let deps: TurnDeps;
let startFails = false;

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Events", slug: `dev-events-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Owner",
		email: `dev-events-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(members).values({
		id: crypto.randomUUID(),
		organizationId: ORG,
		userId: OWNER,
		role: "member",
		createdAt: new Date(),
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
	startFails = false;
	failsOn = null;
	deps = {
		boxes: memoryBoxes(),
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns: {
			start: async () => {
				if (startFails) throw new Error("no workflow");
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
	await db.delete(organizations).where(inArray(organizations.id, [ORG]));
	await db.delete(users).where(eq(users.id, OWNER));
});

async function devAutomation(name = "PR review") {
	const { dev, group } = await owner.chats.createDev({
		organizationId: ORG,
		name: `Scout ${crypto.randomUUID().slice(0, 6)}`,
		color: "#F2B23E",
		description: "Reviews pull requests",
	});
	const created = await owner.chats.devAutomations.create({
		devId: dev.id,
		chatId: group.id,
		name,
		prompt: "Review the pull request.",
		triggers: [{ config: { kind: "webhook" as const } }],
	});
	return { dev, group, automationId: created.id };
}

async function githubEvent() {
	const [event] = await db
		.insert(automationEvents)
		.values({
			organizationId: ORG,
			provider: "github",
			eventType: "pull_request.opened",
			externalEventId: crypto.randomUUID(),
			title: "Fix the flaky deploy",
			url: "https://github.com/acme/app/pull/482",
			payload: { pull_request: { number: 482 } },
		})
		.returning({ id: automationEvents.id });
	if (!event) throw new Error("no event");
	return event.id;
}

async function dispatch(automationId: string, eventId: string) {
	const [automation] = await db
		.select()
		.from(automations)
		.where(eq(automations.id, automationId));
	const [trigger] = await db
		.select({ id: automationTriggers.id })
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, automationId));
	if (!automation || !trigger) throw new Error("no automation");
	return dispatchAutomation({
		automation,
		relayUrl: "",
		trigger: { triggerId: trigger.id, eventId },
	});
}

const eventMessagesOf = (groupId: string) =>
	db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId))
		.then((rows) => rows.filter((row) => row.automationRunId !== null));

async function runningTurn(runId: string) {
	const [turn] = await db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.automationRunId, runId));
	if (!turn) throw new Error("no turn");
	await claimTurn(deps, turn.id);
	return turn;
}

async function dispatchedTurn() {
	const { dev, group, automationId } = await devAutomation();
	const outcome = (await dispatch(automationId, await githubEvent())) as {
		runId: string;
	};
	const turn = await runningTurn(outcome.runId);
	published.length = 0;
	const claims = { turnId: turn.id, agentId: dev.id, groupId: group.id };
	return { dev, group, turn, claims, runId: outcome.runId };
}

const eventOf = async (groupId: string) => {
	const [message] = await eventMessagesOf(groupId);
	if (!message) throw new Error("no event message");
	return message;
};

test("a dispatched run posts its event in a thread of the Dev's chat once, and the turn's prompt names it", async () => {
	const { dev, group, automationId } = await devAutomation("PR review");
	const eventId = await githubEvent();
	const first = (await dispatch(automationId, eventId)) as { runId: string };
	await dispatch(automationId, eventId);

	const messages = await eventMessagesOf(group.id);
	expect(messages).toHaveLength(1);
	const [message] = messages;
	expect(message).toMatchObject({
		authorAgentId: dev.id,
		authorId: null,
		text: "PR #482 opened: Fix the flaky deploy",
		automationRunId: first.runId,
		eventStatus: null,
		eventNote: null,
		event: {
			automationId,
			automationName: "PR review",
			source: "github",
			title: "PR #482 opened: Fix the flaky deploy",
			url: "https://github.com/acme/app/pull/482",
		},
	});
	expect(message?.threadId).toBeString();
	expect(sentOf("message.created")).toEqual([]);
	const created = sentOf("thread.created");
	expect(created).toHaveLength(1);
	expect(created[0]?.message).toMatchObject({
		id: message?.id,
		automationRunId: first.runId,
		eventStatus: null,
		event: { source: "github" },
	});
	const [turn] = await db
		.select({ prompt: chatsTurns.prompt })
		.from(chatsTurns)
		.where(eq(chatsTurns.automationRunId, first.runId));
	expect(turn?.prompt).toContain(`#${message?.id.slice(0, 8)}`);
	expect(turn?.prompt).toContain("report_event");
	const { unread, messages: loaded } = await owner.chats.bootstrap({
		organizationId: ORG,
	});
	expect(loaded.some((m) => m.id === message?.id)).toBe(false);
	expect(unread[group.id]).toBe(0);
});

test("a retry carries on a run that an earlier try stored but never gave a turn", async () => {
	const { group, automationId } = await devAutomation();
	const eventId = await githubEvent();
	const [trigger] = await db
		.select({ id: automationTriggers.id })
		.from(automationTriggers)
		.where(eq(automationTriggers.automationId, automationId));
	const [stalled] = await db
		.insert(automationRuns)
		.values({
			automationId,
			organizationId: ORG,
			title: "PR review",
			triggerId: trigger?.id ?? null,
			eventId,
			scheduledFor: null,
			status: "dispatching",
		})
		.returning({ id: automationRuns.id });

	expect(await dispatch(automationId, eventId)).toMatchObject({
		status: "dispatched",
		runId: stalled?.id,
	});
	expect(await dispatch(automationId, eventId)).toEqual({
		status: "conflict",
	});
	const turns = await db
		.select({ id: chatsTurns.id })
		.from(chatsTurns)
		.where(eq(chatsTurns.automationRunId, stalled?.id ?? ""));
	expect(turns).toHaveLength(1);
	expect(await eventMessagesOf(group.id)).toHaveLength(1);
});

test("a run whose turn does not start marks its event failed", async () => {
	const { group, automationId } = await devAutomation();
	startFails = true;
	await dispatch(automationId, await githubEvent());
	expect(await eventOf(group.id)).toMatchObject({
		eventStatus: "failed",
		eventNote: "It could not start.",
	});

	startFails = false;
	const other = await devAutomation();
	failsOn = "thread.created";
	const outcome = await dispatch(other.automationId, await githubEvent());
	expect(outcome.status).toBe("dispatch_failed");
	expect(await eventOf(other.group.id)).toMatchObject({
		eventStatus: "failed",
		eventNote: "It could not start.",
	});
});

test("report_event sets the event's status and note as an update, not an edit; the last call wins", async () => {
	const { group, claims } = await dispatchedTurn();
	await reportEvent(claims, { status: "told", note: "Asked about the deploy" });
	await reportEvent(claims, { status: "did", note: "Commented on the PR" });

	const message = await eventOf(group.id);
	expect(message).toMatchObject({
		eventStatus: "did",
		eventNote: "Commented on the PR",
		editedAt: null,
	});
	const updates = sentOf("message.updated");
	expect(updates.at(-1)?.message).toMatchObject({
		id: message.id,
		eventStatus: "did",
		eventNote: "Commented on the PR",
	});
	expect(updates.at(-1)?.message).not.toHaveProperty("editedAt");
});

test("report_event is refused outside an automation turn, and only an automation turn's step has it", async () => {
	const { dev, group } = await devAutomation();
	const [turn] = await db
		.insert(chatsTurns)
		.values({
			agentId: dev.id,
			groupId: group.id,
			runtime: "function",
			startedBy: "message",
			status: "running",
		})
		.returning();
	const claims = {
		turnId: turn?.id ?? "",
		agentId: dev.id,
		groupId: group.id,
		threadId: null,
	};
	expect(reportEvent(claims, { status: "did", note: "Done" })).rejects.toThrow(
		NOT_AN_EVENT_TURN,
	);
	expect(
		stepChatActions({ ...claims, userId: OWNER }).reportEvent,
	).toBeUndefined();
	expect(
		stepChatActions({ ...claims, userId: OWNER }, { reportsEvent: true })
			.reportEvent,
	).toBeFunction();
});

test("a turn that ends without a report: told when the Dev posted, with its message as the note", async () => {
	const { group, claims, turn } = await dispatchedTurn();
	const long = `The deploy is red again. ${"x".repeat(300)}`;
	await postDevMessage(claims, { text: long, endsTurn: true });
	await settleFunctionTurn(deps, turn.id, { answer: "Told them." });
	await finishTurn(deps, turn.id, { timedOut: false, logged: true });

	const message = await eventOf(group.id);
	expect(message.eventStatus).toBe("told");
	expect(message.eventNote?.startsWith("The deploy is red again.")).toBe(true);
	expect(message.eventNote).toHaveLength(200);
});

test("a turn that ends without a report or a post: skipped, with a note that says so", async () => {
	const { group, turn } = await dispatchedTurn();
	await settleFunctionTurn(deps, turn.id, {
		answer: "Only a typo fix, nothing to do.",
	});
	await finishTurn(deps, turn.id, { timedOut: false, logged: true });
	expect(await eventOf(group.id)).toMatchObject({
		eventStatus: "skipped",
		eventNote: "The Dev reported no result.",
	});
});

test("a turn that fails or is stopped marks its event failed with a plain reason; a report made before stays", async () => {
	const failing = await dispatchedTurn();
	await finishTurn(deps, failing.turn.id, {
		timedOut: false,
		error: "a step of it kept failing: TypeError at /var/task/x.js:12",
	});
	expect(await eventOf(failing.group.id)).toMatchObject({
		eventStatus: "failed",
		eventNote: "A step of it kept failing.",
	});

	const stopped = await dispatchedTurn();
	await db
		.update(chatsTurns)
		.set({ superseded: true })
		.where(eq(chatsTurns.id, stopped.turn.id));
	await finishTurn(deps, stopped.turn.id, { timedOut: false });
	expect(await eventOf(stopped.group.id)).toMatchObject({
		eventStatus: "failed",
		eventNote: "It was stopped before it finished.",
	});

	const reported = await dispatchedTurn();
	await reportEvent(reported.claims, { status: "did", note: "Labelled it" });
	await finishTurn(deps, reported.turn.id, {
		timedOut: false,
		error: "it took too long",
	});
	expect(await eventOf(reported.group.id)).toMatchObject({
		eventStatus: "did",
		eventNote: "Labelled it",
	});
});

/** The lines a person sees in the chat, and whether each `turn.ended` said the chat has the failure. */
async function failureLines(groupId: string) {
	const messages = await db
		.select()
		.from(chatsMessages)
		.where(eq(chatsMessages.groupId, groupId));
	return {
		notes: messages.filter((m) => !m.authorAgentId).map((m) => m.text),
		noted: sentOf("turn.ended").map(({ noted }) => noted),
	};
}

test("a failed automation turn says so once: on its event, or in a note when its event shows a report", async () => {
	const failing = await dispatchedTurn();
	await finishTurn(deps, failing.turn.id, {
		timedOut: false,
		error: "it broke",
	});
	await finishTurn(deps, failing.turn.id, {
		timedOut: false,
		error: "it broke",
		retried: true,
	});
	expect(await failureLines(failing.group.id)).toEqual({
		notes: [],
		noted: [true, true],
	});

	const reported = await dispatchedTurn();
	await reportEvent(reported.claims, { status: "did", note: "Labelled it" });
	await finishTurn(deps, reported.turn.id, {
		timedOut: false,
		error: "it took too long",
	});
	expect(await failureLines(reported.group.id)).toEqual({
		notes: [`${reported.dev.name} couldn't reply: it took too long`],
		noted: [true],
	});

	const { dev, group, automationId } = await devAutomation();
	published.length = 0;
	startFails = true;
	await dispatch(automationId, await githubEvent());
	expect((await eventOf(group.id)).eventStatus).toBe("failed");
	// The turn that would tell the main conversation cannot start either, so the note is there.
	expect(await failureLines(group.id)).toEqual({
		notes: [`${dev.name} couldn't reply: it could not start`],
		noted: [true, true],
	});
});

test("a rejected run posts nothing in the chat", async () => {
	const { group, automationId } = await devAutomation();
	deps.flags = { isFeatureEnabled: () => Promise.resolve(false) } as never;
	const outcome = await dispatch(automationId, await githubEvent());
	expect(outcome.status).toBe("dispatch_failed");
	expect(await eventMessagesOf(group.id)).toEqual([]);
	expect(published.filter((p) => p.data.type === "message.created")).toEqual(
		[],
	);
});
