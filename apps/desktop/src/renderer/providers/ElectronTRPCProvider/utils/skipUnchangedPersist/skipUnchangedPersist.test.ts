import { describe, expect, test } from "bun:test";
import type {
	PersistedClient,
	Persister,
} from "@tanstack/react-query-persist-client";
import { skipUnchangedPersist } from "./skipUnchangedPersist";

const HOUR = 60 * 60 * 1000;

function client(
	data: unknown,
	mutations: PersistedClient["clientState"]["mutations"] = [],
): PersistedClient {
	return {
		timestamp: 0,
		buster: "",
		clientState: {
			mutations,
			queries: [
				{
					queryHash: '["tasks"]',
					queryKey: ["tasks"],
					state: { data, status: "success" },
				},
			],
		} as unknown as PersistedClient["clientState"],
	};
}

function setup() {
	const writes: PersistedClient[] = [];
	let time = 0;
	const inner: Persister = {
		persistClient: (value) => {
			writes.push(value);
		},
		restoreClient: () => undefined,
		removeClient: () => undefined,
	};
	const persister = skipUnchangedPersist(inner, {
		maxSkipMs: HOUR,
		now: () => time,
	});
	return {
		writes,
		persist: (value: PersistedClient) => persister.persistClient(value),
		advance: (ms: number) => {
			time += ms;
		},
	};
}

describe("skipUnchangedPersist", () => {
	test("skips a write when the persisted data is the same object", () => {
		const { writes, persist } = setup();
		const rows = [{ id: 1 }];
		persist(client(rows));
		persist(client(rows));
		expect(writes).toHaveLength(1);
	});

	test("writes when the data changes", () => {
		const { writes, persist } = setup();
		persist(client([{ id: 1 }]));
		persist(client([{ id: 1 }]));
		expect(writes).toHaveLength(2);
	});

	test("writes unchanged data again once the skip window ends", () => {
		const { writes, persist, advance } = setup();
		const rows = [{ id: 1 }];
		persist(client(rows));
		advance(HOUR);
		persist(client(rows));
		expect(writes).toHaveLength(2);
	});

	test("always writes while a mutation is persisted", () => {
		const { writes, persist } = setup();
		const rows = [{ id: 1 }];
		const mutations = [
			{},
		] as unknown as PersistedClient["clientState"]["mutations"];
		persist(client(rows, mutations));
		persist(client(rows, mutations));
		expect(writes).toHaveLength(2);
	});
});
