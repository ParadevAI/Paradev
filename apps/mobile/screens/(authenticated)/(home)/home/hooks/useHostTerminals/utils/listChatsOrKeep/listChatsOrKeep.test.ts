import { expect, test } from "bun:test";
import type { OpenChat } from "../listOpenChats";
import { listChatsOrKeep } from "./listChatsOrKeep";

const chat: OpenChat = {
	sessionId: "s1",
	workspaceId: "w1",
	harness: "claude",
	harnessSessionId: null,
	title: null,
	status: "idle",
	updatedAt: 1,
	live: true,
};

test("a failed chat list keeps the chats already shown and does not count as an answer", async () => {
	expect(
		await listChatsOrKeep(() => Promise.reject(new Error("503")), [chat]),
	).toEqual({ chats: [chat], chatsListed: false });
});

test("an answered chat list replaces the previous one", async () => {
	expect(await listChatsOrKeep(() => Promise.resolve([]), [chat])).toEqual({
		chats: [],
		chatsListed: true,
	});
});
