import { expect, test } from "bun:test";
import type { OpenChat } from "../listOpenChats";
import { listChatsOrKeep, shownChats } from "./listChatsOrKeep";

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

test("before its first answer, a workspace keeps the chats the host-wide list showed for it", () => {
	const other = { ...chat, sessionId: "s2", workspaceId: "w2" };
	expect(
		shownChats({
			scoped: undefined,
			hostWide: [chat, other],
			workspaceId: "w1",
		}),
	).toEqual([chat]);
	expect(
		shownChats({ scoped: [], hostWide: [chat], workspaceId: "w1" }),
	).toEqual([]);
});
