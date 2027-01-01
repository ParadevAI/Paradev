import { afterAll, afterEach, expect, test } from "bun:test";
import type { UserContent } from "@superset/chat/protocol";
import { nativeWebGlobals } from "~/test-setup";
import { type ChatHost, startChatHost } from "./fixtures/chatHost";
import { CHAT_ID, paneTree, WORKSPACE_ID } from "./fixtures/renderPane";

const domEvents = {
	Event: globalThis.Event,
	MessageEvent: globalThis.MessageEvent,
};
Object.assign(globalThis, {
	Event: nativeWebGlobals.Event,
	MessageEvent: nativeWebGlobals.MessageEvent,
});
afterAll(() => Object.assign(globalThis, domEvents));

const { cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { AcpChatPane } = await import("./AcpChatPane");

let host: ChatHost;
afterEach(() => {
	cleanup();
	host.stop();
});

const HELD: UserContent[] = [{ type: "text", text: "held prompt" }];
const chat = (fields: {
	live: boolean;
	closedByUser?: boolean;
	harness?: string | null;
}) => ({
	session: {
		id: CHAT_ID,
		status: "idle",
		harnessSessionId:
			fields.harness === undefined ? "harness-1" : fields.harness,
		...(fields.closedByUser ? { closedByUser: true } : {}),
	},
	live: fields.live,
});
const replacement = (fields: { live: boolean; status: string }) => ({
	session: { id: "created-1", status: fields.status },
	live: fields.live,
});

function open(props: Parameters<typeof paneTree>[2] = {}) {
	const { tree, events } = paneTree(AcpChatPane, host.url, props);
	const view = render(tree);
	return { view, events };
}

function calledFor(path: string, sessionId: string) {
	return host.callsTo(path).some((call) => call.input.sessionId === sessionId);
}

/** The pane asks again after a host event, so whatever it decided on the earlier answer has reached the host. */
async function afterAnotherCheck() {
	const asked = host.callsTo("getSession").length;
	host.sessionsChanged(WORKSPACE_ID);
	await waitFor(() =>
		expect(host.callsTo("getSession").length).toBeGreaterThan(asked),
	);
}

test("a live chat sends the prompts held for it and is not recovered", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: true }));
	open({ pendingPrompts: [HELD] });

	await waitFor(() => expect(host.callsTo("prompt")).toHaveLength(1));
	expect(host.callsTo("prompt")[0]?.input).toMatchObject({
		sessionId: CHAT_ID,
		content: HELD,
	});
	await afterAnotherCheck();
	expect(host.callsTo("closeSession")).toHaveLength(0);
	expect(host.callsTo("createSession")).toHaveLength(0);
});

test("a stopped chat is closed, resumed as a replacement, and handed over once the replacement is live, holding its prompts meanwhile", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: false }));
	host.setSession("created-1", replacement({ live: true, status: "idle" }));
	const { events } = open({ pendingPrompts: [HELD] });

	await waitFor(() => expect(events.created).toHaveLength(1));
	expect(events.created[0]?.sessionId).toBe("created-1");
	expect(host.callsTo("closeSession")[0]?.input).toEqual({
		sessionId: CHAT_ID,
	});
	expect(host.callsTo("createSession")).toHaveLength(1);
	expect(host.callsTo("createSession")[0]?.input).toMatchObject({
		harness: "claude-acp",
		terminalId: "terminal-1",
		resume: { harnessSessionId: "harness-1", replacesSessionId: CHAT_ID },
	});
	expect(host.callsTo("prompt")).toHaveLength(0);
});

const UPLOAD: UserContent[] = [
	{
		type: "attachment",
		attachmentId: "file-1",
		name: "screen.png",
		mimeType: "image/png",
	},
];

function lostConversation(content = HELD, updates = 0) {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: true }));
	host.setHistory(CHAT_ID, [
		{
			v: 1,
			sessionId: CHAT_ID,
			ts: 1,
			cursor: { epoch: "e1", seq: 1 },
			event: {
				type: "item",
				turnId: "t1",
				item: {
					id: "u1",
					kind: "user_message",
					clientId: "c1",
					startedAtMs: 1,
					content,
				},
			},
		},
		...Array.from({ length: updates }, (_, index) => ({
			v: 1 as const,
			sessionId: CHAT_ID,
			ts: 2,
			cursor: { epoch: "e1", seq: index + 2 },
			event: {
				type: "session" as const,
				session: { status: "running" as const, harness: "claude-acp" },
			},
		})),
		{
			v: 1,
			sessionId: CHAT_ID,
			ts: 2,
			cursor: { epoch: "e1", seq: 2 + updates },
			event: {
				type: "turn",
				turn: {
					id: "t1",
					status: "failed",
					startedAtMs: 1,
					completedAtMs: 2,
					error: { kind: "session_lost", message: "Resource not found" },
				},
			},
		},
	]);
}

test("Continue reuses the agent when the conversation was already recovered", async () => {
	lostConversation();
	const { view } = open();
	const button = await view.findByRole("button", { name: "Continue" });
	await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
	host.setHistory(CHAT_ID, [
		{
			v: 1,
			sessionId: CHAT_ID,
			ts: 3,
			cursor: { epoch: "e1", seq: 3 },
			event: {
				type: "session",
				session: { status: "starting", harness: "claude-acp" },
			},
		},
	]);
	fireEvent.click(button);
	await waitFor(() => expect(host.callsTo("prompt")).toHaveLength(1));
	expect(host.callsTo("prompt")[0]?.input).toMatchObject({
		sessionId: CHAT_ID,
		content: HELD,
	});
	expect(host.callsTo("closeSession")).toHaveLength(0);
	expect(host.callsTo("createSession")).toHaveLength(0);
});

test("Continue reopens a lost conversation even if the old host reports it as idle", async () => {
	lostConversation(UPLOAD, 110);
	host.setSession("created-1", replacement({ live: true, status: "idle" }));
	const { view, events } = open();
	const button = await view.findByRole("button", { name: "Continue" });
	await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
	fireEvent.click(button);
	await waitFor(() =>
		expect(events.created).toEqual([
			{ sessionId: "created-1", prompt: UPLOAD },
		]),
	);
	expect(host.callsTo("closeSession")).toHaveLength(1);
	expect(host.callsTo("createSession")[0]?.input.resume).toEqual({
		harnessSessionId: "harness-1",
		replacesSessionId: CHAT_ID,
	});
	expect(host.callsTo("prompt")).toHaveLength(0);
});

test("Continue never sends the request to a blank conversation returned by an older host", async () => {
	lostConversation(UPLOAD);
	for (let i = 1; i <= 3; i++)
		host.setSession(`created-${i}`, {
			live: true,
			session: {
				id: `created-${i}`,
				status: "idle",
				harnessSessionId: "fresh",
			},
		});
	const { view, events } = open({ recoveryDelayMs: 1 });
	const button = await view.findByRole("button", { name: "Continue" });
	await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
	host.setSession(CHAT_ID, chat({ live: false }));
	fireEvent.click(button);
	await waitFor(() => expect(host.callsTo("createSession")).toHaveLength(3));
	await view.findByRole("button", { name: "Retry recovery" });
	expect(events.created).toEqual([]);
	expect(host.callsTo("prompt")).toHaveLength(0);
	await waitFor(() =>
		expect(calledFor("closeSession", "created-3")).toBe(true),
	);
});

test("three failed resumes stop automatic recovery until the user retries", async () => {
	lostConversation();
	for (let i = 1; i <= 3; i++)
		host.setSession(
			`created-${i}`,
			replacement({ live: true, status: "dead" }),
		);
	host.setSession("created-4", replacement({ live: true, status: "idle" }));
	const { view, events } = open({ recoveryDelayMs: 1 });
	const button = await view.findByRole("button", { name: "Continue" });
	await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
	host.setSession(CHAT_ID, chat({ live: false }));
	fireEvent.click(button);
	await waitFor(() => expect(host.callsTo("createSession")).toHaveLength(3));
	await view.findByRole("button", { name: "Retry recovery" });
	await afterAnotherCheck();
	expect(host.callsTo("createSession")).toHaveLength(3);
	expect(view.getByRole("button", { name: "Start a new chat" })).toBeTruthy();
	fireEvent.click(view.getByRole("button", { name: "Retry recovery" }));
	await waitFor(() =>
		expect(events.created).toEqual([{ sessionId: "created-4", prompt: HELD }]),
	);
	expect(host.callsTo("createSession")).toHaveLength(4);
	expect(host.callsTo("prompt")).toHaveLength(0);
});

test("a missing replacement uses up an attempt without receiving the pending prompt", async () => {
	lostConversation();
	for (let i = 1; i <= 3; i++)
		host.setSession(
			`created-${i}`,
			replacement({ live: false, status: "starting" }),
		);
	const { view, events } = open({ recoveryDelayMs: 1, recoveryTimeoutMs: 5 });
	const button = await view.findByRole("button", { name: "Continue" });
	await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
	fireEvent.click(button);
	await waitFor(() => expect(host.callsTo("createSession")).toHaveLength(3));
	await view.findByRole("button", { name: "Retry recovery" });
	await waitFor(() =>
		expect(calledFor("closeSession", "created-3")).toBe(true),
	);
	expect(host.callsTo("createSession")).toHaveLength(3);
	expect(host.callsTo("prompt")).toHaveLength(0);
	expect(events.created).toHaveLength(0);
});

test("a chat closed from another client is not recovered", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: false, closedByUser: true }));
	open();
	await waitFor(() => expect(calledFor("getItems", CHAT_ID)).toBe(true));
	await afterAnotherCheck();
	expect(host.callsTo("closeSession")).toHaveLength(0);
	expect(host.callsTo("createSession")).toHaveLength(0);
});

test("a stopped chat whose agent never ran gives back its unsent prompts and starts a fresh session", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: false, harness: null }));
	host.setSession("created-1", replacement({ live: true, status: "idle" }));
	host.setHistory(CHAT_ID, [
		{
			v: 1,
			sessionId: CHAT_ID,
			ts: 1,
			cursor: { epoch: "e1", seq: 1 },
			event: {
				type: "item",
				turnId: "t1",
				item: {
					id: "u1",
					kind: "user_message",
					clientId: "c1",
					startedAtMs: 1,
					content: [{ type: "text", text: "never answered" }],
				},
			},
		},
	]);
	const { events } = open({ agent: { id: "claude" } });

	await waitFor(() => expect(events.created).toHaveLength(1));
	expect(events.restored).toEqual([
		[[{ type: "text", text: "never answered" }]],
	]);
	const created = host.callsTo("createSession")[0]?.input;
	expect(created).toMatchObject({ harness: "claude-acp" });
	expect(created).not.toHaveProperty("resume");
});

test("a side chat shows only its own messages until the copied ones are asked for", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: true }));
	const prompt = (seq: number, text: string) => ({
		v: 1 as const,
		sessionId: CHAT_ID,
		ts: seq,
		cursor: { epoch: "e1", seq },
		event: {
			type: "item" as const,
			turnId: `t${seq}`,
			item: {
				id: `u${seq}`,
				kind: "user_message" as const,
				startedAtMs: seq,
				content: [{ type: "text" as const, text }],
			},
		},
	});
	host.setHistory(CHAT_ID, [
		prompt(1, "main chat prompt"),
		prompt(2, "my side question"),
		{
			v: 1,
			sessionId: CHAT_ID,
			ts: 3,
			cursor: { epoch: "e1", seq: 3 },
			event: {
				type: "session",
				session: {
					status: "idle",
					harness: "claude-acp",
					sideChat: {
						modeId: "plan",
						title: "Fix the build",
						copiedPrompts: 1,
					},
				},
			},
		},
	]);
	const { view } = open();

	await view.findByText("my side question");
	expect(view.queryByText("main chat prompt")).toBeNull();
	expect(view.container.querySelectorAll("[data-message-id]")).toHaveLength(1);
	view.getByRole("button", { name: "Show messages" }).click();
	await view.findByRole("button", { name: "Hide messages" });
});

test("a session started over in a side chat is ask-only, whatever mode the side chat was in", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: false, harness: null }));
	host.setSession("created-1", replacement({ live: true, status: "idle" }));
	const sideChat = { modeId: "plan", title: "Fix the build" };
	open({ agent: { id: "claude" }, modeId: "bypassPermissions", sideChat });

	await waitFor(() =>
		expect(host.callsTo("createSession").length).toBeGreaterThan(0),
	);
	const created = host.callsTo("createSession")[0]?.input;
	expect(created).toMatchObject({ modeId: "plan", sideChat });
	expect(created).not.toHaveProperty("rememberSelections");
});

test("a replacement that is not live yet when the pane closes is closed with it", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: false }));
	host.setSession(
		"created-1",
		replacement({ live: false, status: "starting" }),
	);
	const { view, events } = open();

	await waitFor(() => expect(calledFor("getSession", "created-1")).toBe(true));
	view.unmount();

	await waitFor(() =>
		expect(
			host.callsTo("closeSession").map((call) => call.input),
		).toContainEqual({ sessionId: "created-1" }),
	);
	expect(events.created).toHaveLength(0);
});

test("a change to the workspace's chats asks again, and a chat found stopped is then recovered", async () => {
	host = startChatHost();
	host.setSession(CHAT_ID, chat({ live: true }));
	host.setSession("created-1", replacement({ live: true, status: "idle" }));
	const { events } = open({ pendingPrompts: [HELD] });
	await waitFor(() => expect(host.callsTo("prompt")).toHaveLength(1));

	host.setSession(CHAT_ID, chat({ live: false }));
	host.sessionsChanged(WORKSPACE_ID);

	await waitFor(() => expect(events.created).toHaveLength(1));
	expect(host.callsTo("createSession")[0]?.input).toMatchObject({
		resume: { harnessSessionId: "harness-1", replacesSessionId: CHAT_ID },
	});
});
