import { beforeEach, expect, test } from "bun:test";
import {
	type SendOutcome,
	useBackgroundChatsStore,
} from "@/screens/(authenticated)/workspace/[id]/stores/backgroundChatsStore";
import { usePendingPromptsStore } from "@/screens/(authenticated)/workspace/[id]/stores/pendingPromptsStore";
import { deliverPrompt } from "./deliverPrompt";

const prompt = (value: string) => ({
	commandId: value,
	workspaceId: "workspace",
	content: [{ type: "text" as const, text: value }],
});
const queued = (sessionId = "chat") =>
	usePendingPromptsStore
		.getState()
		.bySession[sessionId]?.map((entry) => entry.commandId) ?? [];
const chats = () => useBackgroundChatsStore.getState();

beforeEach(() => {
	usePendingPromptsStore.setState(
		usePendingPromptsStore.getInitialState(),
		true,
	);
	useBackgroundChatsStore.setState(
		useBackgroundChatsStore.getInitialState(),
		true,
	);
});

function queue(...values: string[]) {
	const prompts = values.map(prompt);
	for (const entry of prompts)
		usePendingPromptsStore.getState().queue("chat", entry);
	return prompts;
}

test("a prompt stays queued while the box is asked, and leaves once taken", async () => {
	const [first] = queue("first", "second");
	let answer = (_outcome: SendOutcome) => {};
	const delivery = deliverPrompt({
		sessionId: "chat",
		prompt: first as never,
		send: () =>
			new Promise<SendOutcome>((resolve) => {
				answer = resolve;
			}),
	});
	expect(queued()).toEqual(["first", "second"]);
	expect(chats().sending).toEqual({ chat: true });

	answer("sent");
	await delivery;
	expect(queued()).toEqual(["second"]);
	expect(chats().sending).toEqual({});
	expect(chats().gaveUp).toEqual({});
});

test("a prompt taken after its chat was replaced leaves the queue of the new chat", async () => {
	const [first] = queue("first");
	await deliverPrompt({
		sessionId: "chat",
		prompt: first as never,
		send: async () => {
			usePendingPromptsStore.getState().move("chat", "resumed");
			return "sent";
		},
	});
	expect(queued("resumed")).toEqual([]);
});

test("a prompt the box refuses stays first and the chat gives up", async () => {
	const [first] = queue("first", "second");
	await deliverPrompt({
		sessionId: "chat",
		prompt: first as never,
		send: async () => "refused",
	});
	expect(queued()).toEqual(["first", "second"]);
	expect(chats().sending).toEqual({});
	expect(chats().gaveUp).toEqual({ chat: "blocked" });
});

test("a prompt the box did not answer waits for a new check", async () => {
	const [first] = queue("first");
	await deliverPrompt({
		sessionId: "chat",
		prompt: first as never,
		send: async () => "unreachable",
	});
	expect(queued()).toEqual(["first"]);
	expect(chats().recheckAt.chat).toBeNumber();
	expect(chats().gaveUp).toEqual({});
});

test("a send that throws counts as refused, and the prompt stays", async () => {
	const [first] = queue("first");
	await deliverPrompt({
		sessionId: "chat",
		prompt: first as never,
		send: () => Promise.reject(new Error("bug")),
	});
	expect(queued()).toEqual(["first"]);
	expect(chats().sending).toEqual({});
	expect(chats().gaveUp).toEqual({ chat: "blocked" });
});

test("a chat with a request in flight does not start a second one", async () => {
	const [first] = queue("first");
	let sends = 0;
	const send = () => {
		sends += 1;
		return new Promise<SendOutcome>(() => {});
	};
	void deliverPrompt({ sessionId: "chat", prompt: first as never, send });
	await deliverPrompt({ sessionId: "chat", prompt: first as never, send });
	expect(sends).toBe(1);
	expect(chats().sending).toEqual({ chat: true });
});
