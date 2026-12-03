import { describe, expect, test } from "bun:test";
import { dehydrate, QueryClient } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import {
	createIdbQueryPersister,
	type PersistedClientStorage,
} from "./createIdbQueryPersister";

function memoryStorage() {
	const values = new Map<string, PersistedClient>();
	let saves = 0;
	const storage: PersistedClientStorage = {
		get: async (key) => values.get(key),
		set: async (key, value) => {
			saves++;
			values.set(key, structuredClone(value));
		},
		del: async (key) => {
			values.delete(key);
		},
	};
	return { storage, saves: () => saves };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
	const queryClient = new QueryClient();
	const { storage, saves } = memoryStorage();
	const persister = createIdbQueryPersister({
		key: "cache",
		storage,
		throttleMs: 0,
	});
	const persist = async () => {
		await persister.persistClient({
			buster: "",
			timestamp: Date.now(),
			clientState: dehydrate(queryClient, {
				shouldDehydrateQuery: (query) => query.queryKey[0] === "kept",
			}),
		});
		await tick();
	};
	return { queryClient, persister, persist, saves };
}

describe("createIdbQueryPersister", () => {
	test("saves only when a persisted query gets new data", async () => {
		const { queryClient, persist, saves } = setup();
		queryClient.setQueryData(["kept"], [1]);
		await persist();
		expect(saves()).toBe(1);

		queryClient.setQueryData(["memory-only"], 1);
		await persist();
		queryClient.setQueryData(["memory-only"], 2);
		await persist();
		expect(saves()).toBe(1);

		queryClient.setQueryData(["kept"], [1, 2], { updatedAt: Date.now() + 1 });
		await persist();
		expect(saves()).toBe(2);
	});

	test("restores Dates as Dates", async () => {
		const { queryClient, persister, persist } = setup();
		const createdAt = new Date("2026-12-01T10:00:00.000Z");
		queryClient.setQueryData(["kept"], [{ createdAt }]);
		await persist();

		const restored = await persister.restoreClient();
		const data = restored?.clientState.queries[0]?.state.data as {
			createdAt: Date;
		}[];
		expect(data[0]?.createdAt).toBeInstanceOf(Date);
		expect(data[0]?.createdAt.getTime()).toBe(createdAt.getTime());
	});

	test("removes the legacy keys on restore", async () => {
		const { storage } = memoryStorage();
		await storage.set("old", {
			buster: "",
			timestamp: 0,
			clientState: { queries: [], mutations: [] },
		});
		const persister = createIdbQueryPersister({
			key: "cache",
			legacyKeys: ["old"],
			storage,
			throttleMs: 0,
		});
		await persister.restoreClient();
		expect(await storage.get("old")).toBeUndefined();
	});
});
