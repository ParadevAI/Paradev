import { expect, test } from "bun:test";
import { loadStoredFirstPage, withLoadedOlder } from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { createChatStore } from "@/lib/chat/chatStore";
import { readStoredCopy, storedCopyWriter } from "./storedCopy";

function openStore() {
	const held = new Map<string, string>();
	const store = createChatStore(
		{
			read: (path) => held.get(path) ?? null,
			write: (path, value) => held.set(path, value),
			remove: (path) => held.delete(path),
			list: () => [],
			removeDirectory: () => held.clear(),
		},
		() => {},
	);
	store.openAccount("ada");
	return { store, held };
}

const page = async () => {
	const stored = await loadStoredFirstPage("c1", async () => ({
		epoch: "e1",
		events: [4, 5].map((seq) => ({
			seq,
			event: {
				type: "item",
				turnId: "t1",
				item: { id: `m${seq}`, kind: "agent_message", text: "hi" },
			} as DurableEvent,
		})),
		nextBeforeSeq: 4,
	}));
	if (!stored) throw new Error("no page");
	return stored;
};

test("a stored chat is shown again from the device, and a fresh page replaces it whole", async () => {
	const { store } = openStore();
	const fresh = await page();
	storedCopyWriter(store)("c1", fresh);

	const copy = readStoredCopy("c1", store);
	expect(copy?.snapshot).toEqual(fresh.snapshot);
	expect(copy?.hasOlder).toBe(false);
	expect(withLoadedOlder(fresh, copy)).toBe(fresh);
});

test("a copy that lost a pending approval's link still tells how far it goes", async () => {
	const { store } = openStore();
	const fresh = await loadStoredFirstPage("c1", async () => ({
		epoch: "e1",
		events: [
			{
				seq: 6,
				event: {
					type: "item",
					turnId: "t1",
					item: {
						id: "approval",
						kind: "approval_request",
						status: "pending",
						link: { url: "https://auth.test/" },
					},
				} as DurableEvent,
			},
		],
		nextBeforeSeq: null,
	}));
	storedCopyWriter(store)("c1", fresh);

	const copy = readStoredCopy("c1", store);
	expect(copy?.epoch).toBe("e1");
	expect(copy?.snapshot.cursor).toEqual({ epoch: "e1", seq: 6 });
});

test("a chat the API no longer has leaves the device", async () => {
	const { store, held } = openStore();
	storedCopyWriter(store)("c1", await page());
	store.flush();
	storedCopyWriter(store)("c1", null);
	store.flush();
	expect(held.size).toBe(0);
});

test("a copy in another format is removed", () => {
	const { store, held } = openStore();
	store.write("stored", "c1", () => '{"v":0}');
	expect(readStoredCopy("c1", store)).toBeUndefined();
	expect(held.size).toBe(0);
});
