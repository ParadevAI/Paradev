import { expect, mock, test } from "bun:test";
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

function transportWith(rewindSession: ChatTransport["rewindSession"]) {
	return {
		rewindSession,
		closeSession: mock(
			async () => {},
		) as unknown as ChatTransport["closeSession"],
	};
}

const base = {
	workspaceId: "w",
	sessionId: "old",
	commandId: "c",
	snapshot,
	text: "second prompt",
};

test("an edit rewinds to the message with its quote, hands over only what came before, and closes the old chat", async () => {
	const inputs: RewindInput[] = [];
	const transport = transportWith(async (input) => {
		inputs.push(input);
		return { sessionId: "new", epoch: "e" };
	});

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
	expect(transport.closeSession).toHaveBeenCalledWith({ sessionId: "old" });
});

test("an edit of the first message has nothing to hand over", async () => {
	const inputs: RewindInput[] = [];
	const transport = transportWith(async (input) => {
		inputs.push(input);
		return { sessionId: "new", epoch: "e" };
	});
	await rewindChat({ ...base, transport, message: FIRST });
	expect(inputs[0]).not.toHaveProperty("handoffPrompt");
});

test("a refused edit leaves the old chat open", async () => {
	const transport = transportWith(async () => {
		throw new Error("refused");
	});
	await expect(
		rewindChat({ ...base, transport, message: EDITED }),
	).rejects.toThrow("refused");
	expect(transport.closeSession).not.toHaveBeenCalled();
});
