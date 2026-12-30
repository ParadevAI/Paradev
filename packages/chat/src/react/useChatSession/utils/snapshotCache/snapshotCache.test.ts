import { afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { emptySnapshot } from "../../../../core";
import {
	cachedSnapshot,
	cacheSnapshot,
	clearSnapshots,
	forgetSnapshot,
	setSnapshotStorage,
} from "./snapshotCache";

describe("snapshotCache", () => {
	test("keeps the five most recently cached sessions", () => {
		const ids = Array.from({ length: 6 }, () => randomUUID());
		for (const id of ids) cacheSnapshot(id, emptySnapshot());
		cacheSnapshot(ids[1] ?? "", emptySnapshot());
		cacheSnapshot(randomUUID(), emptySnapshot());

		expect(cachedSnapshot(ids[0] ?? "")).toBeUndefined();
		expect(cachedSnapshot(ids[2] ?? "")).toBeUndefined();
		expect(cachedSnapshot(ids[1] ?? "")).toBeDefined();
		expect(cachedSnapshot(ids[5] ?? "")).toBeDefined();
	});
});

describe("snapshotCache with a storage", () => {
	afterEach(() => {
		setSnapshotStorage(null);
		clearSnapshots();
	});

	function memoryStorage() {
		const saved = new Map<string, string>();
		setSnapshotStorage({
			read: (id) => saved.get(id) ?? null,
			write: (id, _version, encode) => {
				const text = encode();
				if (text !== null) saved.set(id, text);
			},
			remove: (id) => saved.delete(id),
		});
		return saved;
	}

	const chat = {
		...emptySnapshot(),
		items: new Map([
			[
				"m1",
				{
					item: { kind: "agent_message", id: "m1", text: "hi", startedAtMs: 1 },
					turnId: "t1",
				},
			],
		]),
	};

	test("a snapshot gone from memory is read back from the storage", () => {
		memoryStorage();
		cacheSnapshot("s1", chat);
		clearSnapshots();
		expect(cachedSnapshot("s1")).toEqual(chat);
	});

	test("a forgotten session leaves the storage too", () => {
		const saved = memoryStorage();
		cacheSnapshot("s1", chat);
		forgetSnapshot("s1");
		expect(saved.size).toBe(0);
	});

	test("a saved snapshot that cannot be read is removed", () => {
		const saved = memoryStorage();
		saved.set("s1", '{"v":0}');
		expect(cachedSnapshot("s1")).toBeUndefined();
		expect(saved.size).toBe(0);
	});
});
