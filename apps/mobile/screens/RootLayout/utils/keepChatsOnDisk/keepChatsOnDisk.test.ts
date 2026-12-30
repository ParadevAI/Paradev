import { afterEach, expect, test } from "bun:test";
import { clearSnapshots, setSnapshotStorage } from "@superset/chat/react";
import { createChatStore } from "@/lib/chat/chatStore";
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
			read: () => null,
			write: () => {},
			remove: () => {},
			list: () => [],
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

test("a start with nobody signed in removes them, a start with no answer does not", () => {
	const { session, wipes } = follow();
	session(OFFLINE);
	expect(wipes()).toBe(0);
	session(SIGNED_OUT);
	expect(wipes()).toBe(1);
});
