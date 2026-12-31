import { afterEach, expect, test } from "bun:test";
import type { SessionClient } from "@superset/chat/client";
import {
	cachedSnapshot,
	clearSnapshots,
	prefetchChatSession,
	setSnapshotStorage,
} from "@superset/chat/react";
import { createChatStore } from "@/lib/chat-store";
import { memoryCacheFiles } from "@/lib/testing/memoryCacheFiles";
import { keepChatsOnDisk } from "./keepChatsOnDisk";

type SessionState = Parameters<
	Parameters<Parameters<typeof keepChatsOnDisk>[0]["subscribe"]>[0]
>[0];

const PENDING: SessionState = { data: null, error: null, isPending: true };
const SIGNED_OUT: SessionState = { data: null, error: null, isPending: false };
const OFFLINE: SessionState = {
	data: null,
	error: new Error("offline"),
	isPending: false,
};
const ADA: SessionState = {
	data: { user: { id: "ada" } },
	error: null,
	isPending: false,
};

afterEach(() => {
	setSnapshotStorage(null);
	clearSnapshots();
});

function follow() {
	let wipes = 0;
	const store = createChatStore(
		{
			...memoryCacheFiles().files,
			removeDirectory: () => {
				wipes += 1;
			},
		},
		() => {},
	);
	let next: (state: SessionState) => void = () => {};
	keepChatsOnDisk(
		{
			subscribe: (listener) => {
				next = listener;
				listener(PENDING);
				return () => {};
			},
		},
		store,
	);
	return { store, session: next, wipes: () => wipes };
}

test("the chats on disk go when the account signs out, also with no network", () => {
	const { store, session, wipes } = follow();
	session(ADA);
	expect(store.hasAccount()).toBe(true);
	session(OFFLINE);
	expect(store.hasAccount()).toBe(false);
	expect(wipes()).toBe(1);
});

test("a chat that closes after sign-out is not there for the next account", async () => {
	const { session } = follow();
	session(ADA);
	session(SIGNED_OUT);
	await prefetchChatSession({
		sessionId: "s1",
		getSession: async () => ({ session: null, cursor: null }),
		getOutline: async () => ({
			ok: true,
			outline: { session: null, turns: [], items: [], cursor: null },
		}),
	} as unknown as SessionClient);
	expect(cachedSnapshot("s1")).toBeDefined();
	session(ADA);
	expect(cachedSnapshot("s1")).toBeUndefined();
});

test("a start with nobody signed in removes them, a start with no answer does not", () => {
	const { session, wipes } = follow();
	session(OFFLINE);
	expect(wipes()).toBe(0);
	session(SIGNED_OUT);
	expect(wipes()).toBe(1);
});
