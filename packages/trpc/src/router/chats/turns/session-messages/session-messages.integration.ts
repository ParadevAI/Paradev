import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { stub } from "../../../../../test/stub";

mock.module("../../publish", () => ({ publishChats: () => {} }));

const { db, dbWs } = await import("@superset/db/client");
const { posthog } = await import("../../../../lib/analytics");
stub(posthog, { isFeatureEnabled: () => Promise.resolve(true) });
const {
	chatsHelperMessages,
	chatsTriggerEvents,
	chatsTriggers,
	chatsTurns,
	members,
	organizations,
	users,
} = await import("@superset/db/schema");
const { createExecServer, execServerHandler } = await import(
	"@superset/exec-server"
);
const { createStepModel } = await import("@superset/dev-runtime/model/step");
const { and, asc, eq, inArray, isNull } = await import("drizzle-orm");
const { chatsRouter } = await import("../../chats");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../../../trpc");
const { inlineTurnRuns } = await import("../inline-runs");
const { setChatsTurnRuntime } = await import("../runtime");
const { memoryBoxes } = await import("../scripted");
const { memorySessionLogs } = await import("../session-logs");
const { generateBoxKeys } = await import("../box-tokens");
const { openSession } = await import("../sessions");
const { claimTurn, startRun } = await import("../engine");
const { taskTrigger } = await import("../trigger-store");
const { endTriggerTurn, enqueueTriggerTurn } = await import("../trigger-turns");
const { backgroundSessions, messageBackgroundSession, unreadSessionMessages } =
	await import("./session-messages");
const keys = generateBoxKeys();

type TurnDeps = import("../engine").TurnDeps;
type TurnRuns = import("../engine").TurnRuns;
type StepScript = import("@superset/dev-runtime/model/step").StepScript;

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

const folder = mkdtempSync(join(tmpdir(), "session-messages-"));
for (const [path, content] of Object.entries({
	"AGENTS.md": "Track the launch.",
	"memory/you.md": "- Mornings.",
})) {
	const full = join(folder, "agent", path);
	mkdirSync(dirname(full), { recursive: true });
	writeFileSync(full, content);
}
const execServer = execServerHandler(
	createExecServer({ root: join(folder, "jobs"), cwd: folder }),
	() => true,
);
const FILE_READS = ["fs/readDirectory", "fs/getMetadata", "fs/readFile"];
const execFetch: NonNullable<TurnDeps["execFetch"]> = async (url, init) => {
	const method = url.slice(url.indexOf("exec/v1/") + "exec/v1/".length);
	const params = JSON.parse(String(init.body)) as { path?: string };
	const path = params.path?.replace(/^\/agent(?=\/|$)/, join(folder, "agent"));
	if (!FILE_READS.includes(method) || path === params.path) {
		return Response.json(
			{ error: { code: "FORBIDDEN", message: `not in this test: ${method}` } },
			{ status: 403 },
		);
	}
	return execServer(
		new Request(new URL(url, "http://box.test"), {
			method: "POST",
			headers: init.headers,
			body: JSON.stringify({ ...params, path }),
		}),
	);
};

function recordedRuns() {
	const started: string[] = [];
	const runs: TurnRuns = {
		async start(turnId) {
			started.push(turnId);
			return { outcome: async () => ({ cancelled: true }) };
		},
		idleStop: async () => {},
		settled: async () => {},
		free: async () => {},
		watchJob: async () => {},
		runHelper: async () => {},
		agentsEnded: async () => {},
		retryTrigger: async () => {},
	};
	return { runs, started };
}

let deps: TurnDeps;

function testDeps(turnRuns: TurnRuns, script: Partial<StepScript> = {}) {
	return {
		boxes: memoryBoxes(),
		runner: {
			start: async () => {},
			cancel: async () => {},
			busy: async () => false,
		},
		turnRuns,
		boxKeys: () => keys,
		execFetch,
		boxApiUrl: "http://api.test",
		fauxModel: true,
		greets: false,
		idleTimeoutMs: 60_000,
		functionTurns: {
			...memorySessionLogs(),
			model: (definition) =>
				createStepModel({
					tiers: definition.model.tiers,
					gatewayKey: null,
					script: { reply: () => "hi", ...script },
				}),
			apiUrl: "http://api.test",
		},
	} satisfies TurnDeps;
}

function useRecordedRuns() {
	const recorded = recordedRuns();
	deps = testDeps(recorded.runs);
	setChatsTurnRuntime(deps);
	return recorded;
}

async function newDev() {
	const { group, dev } = await owner.chats.createDev({
		organizationId: ORG,
		name: `Bee ${crypto.randomUUID().slice(0, 4)}`,
		color: "#F2B23E",
		description: "Keeps tasks",
	});
	const trigger = await taskTrigger(dev.id, group.id, new Date());
	const chat = await openSession(dev.id, group.id);
	const parent = {
		agentId: dev.id,
		groupId: group.id,
		sessionId: chat.id,
		turnId: crypto.randomUUID(),
		userId: OWNER,
		canBackground: true,
	};
	return { groupId: group.id, devId: dev.id, trigger, parent };
}

async function newTurn(
	values: Partial<typeof chatsTurns.$inferInsert> &
		Pick<typeof chatsTurns.$inferInsert, "agentId" | "groupId">,
) {
	const [turn] = await db
		.insert(chatsTurns)
		.values({ runtime: "function", ...values })
		.returning();
	if (!turn) throw new Error("the turn was not stored");
	return turn;
}

const turnsOf = (devId: string) =>
	db
		.select()
		.from(chatsTurns)
		.where(eq(chatsTurns.agentId, devId))
		.orderBy(asc(chatsTurns.createdAt));

const noticesOf = async (devId: string) =>
	(await turnsOf(devId)).filter(
		(turn) =>
			!turn.triggerId && turn.prompt?.startsWith("## Background notice"),
	);

beforeAll(async () => {
	await db
		.insert(organizations)
		.values({ id: ORG, name: "Sm Org", slug: `sm-org-${suffix}` });
	await db.insert(users).values({
		id: OWNER,
		name: "Ana",
		email: `sm-owner-${suffix}@example.com`,
		organizationIds: [ORG],
	});
	await db.insert(members).values({
		id: crypto.randomUUID(),
		organizationId: ORG,
		userId: OWNER,
		role: "member" as const,
		createdAt: new Date(),
	});
});

afterAll(async () => {
	setChatsTurnRuntime(null);
	await db.delete(organizations).where(eq(organizations.id, ORG));
	await db.delete(users).where(inArray(users.id, [OWNER]));
	await dbWs.$client.end?.().catch(() => {});
	rmSync(folder, { recursive: true, force: true });
});

test("the chat's send_message starts a turn in the background session, and its answer comes back as a notice that list_agents also shows", async () => {
	const { groupId, devId, trigger, parent } = await newDev();
	const runs = inlineTurnRuns(() => deps);
	deps = testDeps(runs, {
		act: (prompt) =>
			prompt.includes("Ask Task updates")
				? {
						name: "send_message",
						arguments: { to: "Task updates", message: "Which tasks are open?" },
					}
				: undefined,
		reply: (prompt) =>
			prompt.startsWith("## Message from your chat session")
				? "Two tasks are open."
				: "hi",
	});
	setChatsTurnRuntime(deps);
	const chatTurn = await newTurn({
		agentId: devId,
		groupId,
		userId: OWNER,
		prompt: "Ask Task updates what is open",
	});
	await startRun(deps, chatTurn.id);
	await runs.idle();

	const [inSession] = (await turnsOf(devId)).filter(
		(turn) => turn.triggerId === trigger.id,
	);
	expect(inSession).toMatchObject({ status: "ended", error: null });
	expect(inSession?.prompt).toContain("Which tasks are open?");
	expect(inSession?.answer).toBe("Two tasks are open.");
	const session = await openSession(devId, groupId, trigger.id);
	const [notice] = await noticesOf(devId);
	expect(notice?.prompt).toContain(
		[
			"<task-notification>",
			`<task-id>${session.id}</task-id>`,
			"<task-type>session</task-type>",
			"<status>completed</status>",
			'<summary>Background session "Task updates" answered your message</summary>',
			"<result>Two tasks are open.</result>",
			"</task-notification>",
		].join("\n"),
	);
	expect(await backgroundSessions(parent)).toMatchObject([
		{
			id: session.id,
			name: "Task updates",
			paused: false,
			running: false,
			lastText: "Two tasks are open.",
		},
	]);
});

test("an events turn reads a waiting message at its next step, and its answer comes back as a notice", async () => {
	const { groupId, devId, trigger } = await newDev();
	const runs = inlineTurnRuns(() => deps);
	deps = testDeps(runs, {
		events: (prompt) =>
			prompt.includes("Anything else open?")
				? "Handled the comment; nothing else is open."
				: "Handled the comment.",
	});
	setChatsTurnRuntime(deps);
	const session = await openSession(devId, groupId, trigger.id);
	await db.insert(chatsTriggerEvents).values({
		triggerId: trigger.id,
		agentId: devId,
		deliveryId: crypto.randomUUID(),
		title: "Ana commented",
		payload: { text: "Add the totals" },
		byUserId: OWNER,
	});
	await db.insert(chatsHelperMessages).values({
		sessionId: session.id,
		text: "(A message from your chat session, sent with `send_message`. Answer it in your final message: that goes back to the chat session.)\n\nAnything else open?",
	});
	await enqueueTriggerTurn(deps, trigger, OWNER);
	await runs.idle();

	const inSession = (await turnsOf(devId)).filter(
		(turn) => turn.triggerId === trigger.id,
	);
	expect(inSession).toHaveLength(1);
	expect(inSession[0]?.prompt).toBeNull();
	expect(inSession[0]?.answer).toBe(
		"Handled the comment; nothing else is open.",
	);
	const [notice] = await noticesOf(devId);
	expect(notice?.prompt).toContain(
		"<result>Handled the comment; nothing else is open.</result>",
	);
});

test("only the chat's own session of the same Dev and chat sees and reaches its background sessions", async () => {
	const a = await newDev();
	const b = await newDev();
	useRecordedRuns();
	const target = await openSession(a.devId, a.groupId, a.trigger.id);
	const triggerSession = { ...a.parent, sessionId: target.id };
	const otherDev = { ...b.parent };
	const otherChat = { ...a.parent, groupId: b.groupId };
	for (const parent of [triggerSession, otherDev, otherChat]) {
		const seen = (await backgroundSessions(parent)).map((s) => s.id);
		expect(seen).not.toContain(target.id);
		await expect(
			messageBackgroundSession(deps, parent, {
				id: target.id,
				message: "hi",
			}),
		).rejects.toThrow(`No agent ${target.id} in this chat.`);
	}
	await expect(
		messageBackgroundSession(deps, a.parent, { id: "nope", message: "hi" }),
	).rejects.toThrow("No agent nope in this chat.");
	expect((await turnsOf(a.devId)).filter((turn) => turn.triggerId)).toEqual([]);
});

test("a paused trigger's session takes no message", async () => {
	const { devId, trigger, parent, groupId } = await newDev();
	const { started } = useRecordedRuns();
	await db
		.update(chatsTriggers)
		.set({ paused: true })
		.where(eq(chatsTriggers.id, trigger.id));
	const session = await openSession(devId, groupId, trigger.id);
	expect((await backgroundSessions(parent))[0]?.paused).toBe(true);
	await expect(
		messageBackgroundSession(deps, parent, { id: session.id, message: "hi" }),
	).rejects.toThrow(
		`Background session Task updates (${session.id}) is paused: it takes no message.`,
	);
	expect(started).toEqual([]);
});

test("a message to a session where a turn runs is queued for that turn's next step, and starts no turn", async () => {
	const { devId, trigger, parent, groupId } = await newDev();
	const { started } = useRecordedRuns();
	const running = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "running",
		startedAt: new Date(),
	});
	const session = await openSession(devId, groupId, trigger.id);
	expect((await backgroundSessions(parent))[0]?.running).toBe(true);
	expect(
		await messageBackgroundSession(deps, parent, {
			id: session.id,
			message: "Stop the deploy",
		}),
	).toBe("queued");
	expect(started).toEqual([]);
	expect((await turnsOf(devId)).map((turn) => turn.id)).toEqual([running.id]);
	const unread = await unreadSessionMessages(trigger.id);
	expect(unread).toHaveLength(1);
	expect(unread[0]?.text).toEndWith("\n\nStop the deploy");
});

test("a message to an idle session starts a turn there with the message as its input", async () => {
	const { devId, trigger, parent, groupId } = await newDev();
	const { started } = useRecordedRuns();
	const session = await openSession(devId, groupId, trigger.id);
	expect(
		await messageBackgroundSession(deps, parent, {
			id: session.id,
			message: "Which tasks are open?",
		}),
	).toBe("started");
	const [turn] = await turnsOf(devId);
	expect(turn).toMatchObject({
		triggerId: trigger.id,
		userId: OWNER,
		status: "queued",
		runtime: "function",
	});
	expect(turn?.prompt).toStartWith("## Message from your chat session\n");
	expect(turn?.prompt).toEndWith("Which tasks are open?");
	expect(started).toEqual([turn?.id ?? ""]);
});

test("a message turn waits while an events turn runs in the same session", async () => {
	const { devId, trigger, parent, groupId } = await newDev();
	useRecordedRuns();
	const session = await openSession(devId, groupId, trigger.id);
	await messageBackgroundSession(deps, parent, {
		id: session.id,
		message: "Status?",
	});
	const [message] = await turnsOf(devId);
	await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "running",
		startedAt: new Date(),
	});
	expect(await claimTurn(deps, message?.id ?? "")).toEqual({ kind: "wait" });
});

test("an events turn that read a message ends with a notice to the chat; one that read none sends nothing", async () => {
	const { devId, trigger, groupId } = await newDev();
	useRecordedRuns();
	const session = await openSession(devId, groupId, trigger.id);
	const at = (s: number) => new Date(Date.UTC(2026, 11, 18, 9, 0, s));
	const quiet = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "ended",
		startedAt: at(0),
		endedAt: at(10),
		answer: "Handled one comment.",
		steps: 1,
	});
	await endTriggerTurn(deps, quiet.id);
	expect(await noticesOf(devId)).toEqual([]);

	const told = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "ended",
		userId: OWNER,
		startedAt: at(20),
		endedAt: at(30),
		error: "it took too long",
		steps: 3,
	});
	await db
		.insert(chatsHelperMessages)
		.values({ sessionId: session.id, text: "Status?", readAt: at(25) });
	await endTriggerTurn(deps, told.id);
	const [notice] = await noticesOf(devId);
	expect(notice?.prompt).toContain("<status>failed</status>");
	expect(notice?.prompt).toContain(
		'<summary>Background session "Task updates" failed on your message: it took too long</summary>',
	);
	expect(notice?.userId).toBe(OWNER);
});

test("once the chat heard back, the messages the ended turn read go; one read after it ended stays for the next turn", async () => {
	const { devId, trigger, groupId } = await newDev();
	useRecordedRuns();
	const session = await openSession(devId, groupId, trigger.id);
	const at = (s: number) => new Date(Date.UTC(2026, 11, 18, 10, 0, s));
	const turn = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "ended",
		startedAt: at(0),
		endedAt: at(10),
		answer: "Two tasks are open.",
		steps: 2,
	});
	await db.insert(chatsHelperMessages).values([
		{ sessionId: session.id, text: "Status?", readAt: at(5) },
		{ sessionId: session.id, text: "And the totals?", readAt: at(12) },
	]);
	await endTriggerTurn(deps, turn.id);
	expect(await noticesOf(devId)).toHaveLength(1);
	const left = await db
		.select({ text: chatsHelperMessages.text })
		.from(chatsHelperMessages)
		.where(eq(chatsHelperMessages.sessionId, session.id));
	expect(left).toEqual([{ text: "And the totals?" }]);
});

test("a message the ended turn never read starts the next turn in that session", async () => {
	const { devId, trigger, groupId } = await newDev();
	const { started } = useRecordedRuns();
	const session = await openSession(devId, groupId, trigger.id);
	const ended = await newTurn({
		agentId: devId,
		groupId,
		triggerId: trigger.id,
		status: "ended",
		startedAt: new Date(),
		endedAt: new Date(),
		answer: "Nothing to do.",
		steps: 1,
	});
	await db
		.insert(chatsHelperMessages)
		.values({ sessionId: session.id, text: "Status?" });
	await endTriggerTurn(deps, ended.id);
	const next = (await turnsOf(devId)).find(
		(turn) => turn.triggerId && turn.id !== ended.id,
	);
	expect(next?.prompt).toStartWith("## Message from your chat session\n");
	expect(next?.prompt).toEndWith("Status?");
	expect(started).toEqual([next?.id ?? ""]);
	expect(
		await db
			.select()
			.from(chatsHelperMessages)
			.where(
				and(
					eq(chatsHelperMessages.sessionId, session.id),
					isNull(chatsHelperMessages.readAt),
				),
			),
	).toEqual([]);
});
