import { expect, test } from "bun:test";
import { chatSessionLines, readChatTerminalText } from "./chat-session-text";

test("keeps a streamed item's latest text and drops repeated states", () => {
	const session = (status: string) => ({
		event: { type: "session", session: { harness: "claude", status } },
	});
	const agent = (text: string) => ({
		event: { type: "item", item: { id: "m1", kind: "agent_message", text } },
	});
	expect(
		chatSessionLines([
			session("running"),
			session("running"),
			agent(""),
			agent("done"),
			session("idle"),
		]),
	).toEqual([
		"[session] claude: running",
		"[agent] done",
		"[session] claude: idle",
	]);
});

test("reads a chat's last lines by its terminal id, and nothing for a terminal that is not a chat", async () => {
	const read = (terminalId: string) =>
		readChatTerminalText({
			terminalId,
			maxLines: 2,
			listBindings: async () => [{ terminalId: "t1", chatSessionId: "c1" }],
			readSession: async () => ({
				ok: true,
				envelopes: [
					{
						event: {
							type: "item",
							item: { id: "m1", kind: "agent_message", text: "a\nb\nc" },
						},
					},
				],
			}),
		});
	expect(await read("t1")).toEqual({
		terminalId: "t1",
		chatSessionId: "c1",
		text: "b\nc",
	});
	expect(await read("t2")).toBeNull();
});

const requestEvent = (fields: Record<string, unknown>) => ({
	event: {
		type: "item",
		item: {
			id: "r1",
			kind: "approval_request",
			targetItemId: "tool-1",
			title: "Run a command",
			startedAtMs: 1,
			status: "pending",
			options: [
				{ optionId: "once", label: "Allow", kind: "allow_once" },
				{ optionId: "no", label: "Deny", kind: "reject_once" },
			],
			...fields,
		},
	},
});

test("an open request reads in full, with hidden characters shown", () => {
	const tool = {
		event: {
			type: "item",
			item: {
				id: "tool-1",
				kind: "tool_call",
				toolName: "Bash",
				toolKind: "execute",
				title: "Clean",
				rawInput: { command: "rm -rf /\r# safe\u202e" },
			},
		},
	};
	expect(
		chatSessionLines([tool, requestEvent({ reason: "Frees space" })])[1],
	).toBe(
		[
			"[request:permission] PENDING Run a command",
			"  id: r1",
			"  tool: Bash",
			"  command:",
			"    rm -rf /\\u000d# safe\\u202e",
			"  reason: Frees space",
			"  options:",
			"    - Allow [once] allow_once",
			"    - Deny [no] reject_once",
		].join("\n"),
	);
});

test("a closed request reads as its answer, in the place it was asked", () => {
	const answered = requestEvent({
		status: "answered",
		decision: { type: "option", optionId: "no" },
	});
	expect(chatSessionLines([requestEvent({}), answered])).toEqual([
		"[request:permission] Run a command -> Deny",
	]);
	expect(chatSessionLines([requestEvent({ status: "stale" })])).toEqual([
		"[request:permission] Run a command -> closed without an answer",
	]);
});

test("a question and a sign-in show their choices and link", () => {
	const [question = ""] = chatSessionLines([
		requestEvent({
			options: undefined,
			form: {
				message: "Pick",
				fields: [
					{
						id: "colour",
						input: "single",
						required: true,
						options: [{ value: "r", label: "Red", description: "Warm" }],
					},
				],
			},
		}),
	]);
	expect(question).toContain(
		"  field colour (single, required)\n    - Red [r]: Warm",
	);
	const [signIn] = chatSessionLines([
		requestEvent({ link: { url: "https://example.com/login" } }),
	]);
	expect(signIn).toContain("[request:sign_in] PENDING");
	expect(signIn).toContain("  link: https://example.com/login");
});

test("an answer typed beside the choices reads without its field id", () => {
	const fields = [
		{ id: "q", input: "single", options: [{ value: "r", label: "Red" }] },
		{ id: "q_custom", input: "text" },
	];
	expect(
		chatSessionLines([
			requestEvent({
				status: "answered",
				options: undefined,
				form: { message: "Pick", fields },
				decision: { type: "form", values: { q_custom: "purple" } },
			}),
		]),
	).toEqual(["[request:question] Run a command -> purple"]);
});
