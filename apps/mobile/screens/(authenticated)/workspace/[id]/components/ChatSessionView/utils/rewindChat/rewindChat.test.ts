import { expect, test } from "bun:test";
import type { ChatTransport } from "@superset/chat/client";
import {
	emptySnapshot,
	type SessionSnapshot,
	withQuotedReplies,
} from "@superset/chat/core";
import type { Item, UserMessage } from "@superset/chat/protocol";
import { rewindChat } from "./rewindChat";

type RewindInput = Parameters<ChatTransport["rewindSession"]>[0];

function userMessage(id: string, atMs: number, text: string): UserMessage {
	return {
		id,
		kind: "user_message",
		startedAtMs: atMs,
		content: [{ type: "text", text }],
	};
}

const REPLY = {
	id: "a1",
	kind: "agent_message",
	startedAtMs: 2,
	completedAtMs: 3,
	text: "first reply",
} as Item;
const FIRST = userMessage("u1", 1, "first prompt");
const EDITED = userMessage(
	"u2",
	4,
	withQuotedReplies(["first reply"], "secnd prompt"),
);
const LATER = userMessage("u3", 6, "later prompt");

const snapshot: SessionSnapshot = {
	...emptySnapshot(),
	items: new Map(
		[FIRST, REPLY, EDITED, LATER].map((item, index) => [
			item.id,
			{ item, turnId: index < 2 ? "t1" : `t${index}` },
		]),
	),
};

const base = {
	workspaceId: "w",
	sessionId: "old",
	commandId: "c",
	snapshot,
	text: "second prompt",
};

test("an edit rewinds to the message with its quote and hands over only what came before", async () => {
	const inputs: RewindInput[] = [];
	const transport = {
		rewindSession: async (input: RewindInput) => {
			inputs.push(input);
			return { sessionId: "new", epoch: "e" };
		},
	};

	expect(await rewindChat({ ...base, transport, message: EDITED })).toBe("new");

	const [input] = inputs;
	expect(input).toMatchObject({
		commandId: "c",
		sessionId: "old",
		itemId: "u2",
		workspaceId: "w",
		prompt: withQuotedReplies(["first reply"], "second prompt"),
	});
	expect(input?.handoffPrompt).toContain("User: first prompt");
	expect(input?.handoffPrompt).toContain("first reply");
	expect(input?.handoffPrompt).not.toContain("secnd prompt");
	expect(input?.handoffPrompt).not.toContain("later prompt");
});

test("an edit of the first message has nothing to hand over", async () => {
	const inputs: RewindInput[] = [];
	const transport = {
		rewindSession: async (input: RewindInput) => {
			inputs.push(input);
			return { sessionId: "new", epoch: "e" };
		},
	};
	await rewindChat({ ...base, transport, message: FIRST });
	expect(inputs[0]).not.toHaveProperty("handoffPrompt");
});
