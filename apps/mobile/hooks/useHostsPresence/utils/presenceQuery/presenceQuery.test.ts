import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import {
	environmentManager,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import type { HostPresence } from "../../useHostsPresence";
import {
	hasFailedSinceSuccess,
	PRESENCE_REFETCH_INTERVAL_MS,
	presenceQueryOptions,
} from "./presenceQuery";

beforeEach(() => {
	environmentManager.setIsServer(() => false);
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
	environmentManager.setIsServer(() => typeof window === "undefined");
});

async function settle() {
	for (let i = 0; i < 5; i++) await Promise.resolve();
}

test("a presence poll that only moves an online host's ping time does not notify, a host going offline does", async () => {
	const client = new QueryClient();
	let online = true;
	let pings = 0;
	const answer = () =>
		new Map<string, HostPresence>([
			["org:m1", { online, lastSeenAt: ++pings }],
		]);
	const observer = new QueryObserver(
		client,
		presenceQueryOptions({
			relayUrl: "https://relay",
			routingKeys: ["org:m1"],
			enabled: true,
			queryFn: async () => answer(),
		}),
	);
	let notifications = 0;
	const unsubscribe = observer.subscribe(() => {
		notifications++;
	});
	await settle();
	const first = observer.getCurrentResult().data;
	const afterFirst = notifications;

	jest.advanceTimersByTime(PRESENCE_REFETCH_INTERVAL_MS);
	await settle();
	expect(observer.getCurrentResult().data).toBe(first);
	expect(notifications).toBe(afterFirst);

	online = false;
	jest.advanceTimersByTime(PRESENCE_REFETCH_INTERVAL_MS);
	await settle();
	expect(observer.getCurrentResult().data?.get("org:m1")?.online).toBe(false);
	expect(notifications).toBeGreaterThan(afterFirst);
	unsubscribe();
	client.clear();
});

test("a failure stays failed while the next attempt runs, until a success", () => {
	expect(
		hasFailedSinceSuccess({
			failureCount: 0,
			errorUpdatedAt: 20,
			dataUpdatedAt: 10,
		}),
	).toBe(true);
	expect(
		hasFailedSinceSuccess({
			failureCount: 0,
			errorUpdatedAt: 20,
			dataUpdatedAt: 30,
		}),
	).toBe(false);
});

test("opening a screen rechecks offline hosts and reuses an online answer", async () => {
	const client = new QueryClient();
	let online = false;
	let calls = 0;
	const options = presenceQueryOptions({
		relayUrl: "https://relay",
		routingKeys: ["org:m1"],
		enabled: true,
		queryFn: async () => {
			calls++;
			return new Map([["m1", { online, lastSeenAt: null }]]);
		},
	});
	const open = async () => {
		const observer = new QueryObserver(client, options);
		const unsubscribe = observer.subscribe(() => {});
		await settle();
		unsubscribe();
	};
	await open();
	online = true;
	await open();
	expect(calls).toBe(2);
	await open();
	expect(calls).toBe(2);
	client.clear();
});
