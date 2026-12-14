import { describe, expect, test } from "bun:test";
import { dehydrate, QueryClient } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";
import {
	createIdbQueryPersister,
	type PersistedClientStorage,
} from "./createIdbQueryPersister";

function memoryStorage() {
	const values = new Map<string, PersistedClient>();
	const written: PersistedClient[] = [];
	const failures = { set: 0, del: false };
	const storage: PersistedClientStorage = {
		get: async (key) => values.get(key),
		set: async (key, value) => {
			if (failures.set > 0) {
				failures.set--;
				throw new Error("quota");
			}
			const copy = structuredClone(value);
			written.push(copy);
			values.set(key, copy);
		},
		del: async (key) => {
			if (failures.del) throw new Error("blocked");
			values.delete(key);
		},
	};
	return { storage, written, failures };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup() {
	const queryClient = new QueryClient();
	const { storage, written, failures } = memoryStorage();
	const errors: unknown[] = [];
	const persister = createIdbQueryPersister({
		key: "cache",
		storage,
		throttleMs: 0,
		onError: (error) => errors.push(error),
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
	return {
		queryClient,
		persister,
		persist,
		written,
		failures,
		errors,
		storage,
	};
}

const lastData = (written: PersistedClient[]) =>
	written.at(-1)?.clientState.queries[0]?.state.data;

describe("createIdbQueryPersister", () => {
	test("saves only when a persisted query gets new data", async () => {
		const { queryClient, persist, written } = setup();
		queryClient.setQueryData(["kept"], [1]);
		await persist();
		expect(written).toHaveLength(1);

		queryClient.setQueryData(["memory-only"], 1);
		await persist();
		queryClient.setQueryData(["memory-only"], 2);
		await persist();
		expect(written).toHaveLength(1);

		queryClient.setQueryData(["kept"], [1, 2], { updatedAt: Date.now() + 1 });
		await persist();
		expect(written).toHaveLength(2);
	});

	test("saves an update that reuses the previous updatedAt", async () => {
		const { queryClient, persist, written } = setup();
		queryClient.setQueryData(["kept"], "first", { updatedAt: 1_000 });
		await persist();
		queryClient.setQueryData(["kept"], "second", { updatedAt: 1_000 });
		await persist();
		expect(lastData(written)).toBe("second");
	});

	test("keeps a snapshot whose save failed for the next save, and reports once", async () => {
		const { queryClient, persist, written, failures, errors } = setup();
		failures.set = 2;
		queryClient.setQueryData(["kept"], "unsaved");
		await persist();
		await persist();
		expect(written).toHaveLength(0);
		expect(errors).toHaveLength(1);

		await persist();
		expect(lastData(written)).toBe("unsaved");
		expect(errors).toHaveLength(1);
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
			onError: () => {},
		});
		await persister.restoreClient();
		await tick();
		expect(await storage.get("old")).toBeUndefined();
	});

	test("restores the snapshot when a legacy delete fails", async () => {
		const { storage, failures } = memoryStorage();
		const errors: unknown[] = [];
		const snapshot: PersistedClient = {
			buster: "",
			timestamp: 1,
			clientState: { queries: [], mutations: [] },
		};
		await storage.set("cache", snapshot);
		failures.del = true;
		const persister = createIdbQueryPersister({
			key: "cache",
			legacyKeys: ["old"],
			storage,
			throttleMs: 0,
			onError: (error) => errors.push(error),
		});
		expect(await persister.restoreClient()).toEqual(snapshot);
		await tick();
		expect(errors).toHaveLength(1);
	});
});
