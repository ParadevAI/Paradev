import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import {
	environmentManager,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import type { HostWorkspaceRow } from "@/lib/host-service/client";
import {
	hostWorkspacesQueryOptions,
	WORKSPACES_REFETCH_INTERVAL_MS,
} from "./hostWorkspacesQuery";

const host = { organizationId: "org", machineId: "m1", isOnline: true };

beforeEach(() => {
	environmentManager.setIsServer(() => false);
	jest.useFakeTimers();
});
afterEach(() => {
	jest.useRealTimers();
	environmentManager.setIsServer(() => typeof window === "undefined");
});

async function intervals(count: number) {
	for (let i = 0; i < count; i++) {
		jest.advanceTimersByTime(WORKSPACES_REFETCH_INTERVAL_MS);
		for (let j = 0; j < 5; j++) await Promise.resolve();
	}
	for (let j = 0; j < 5; j++) await Promise.resolve();
}

test("a list answer with the same rows keeps the same data, though its dates are new objects", async () => {
	const client = new QueryClient();
	let name = "Fix login";
	const list = async () =>
		[
			{
				id: "w1",
				hostId: "m1",
				name,
				createdAt: new Date(1),
				updatedAt: new Date(2),
			},
		] as unknown as HostWorkspaceRow[];
	const observer = new QueryObserver(
		client,
		hostWorkspacesQueryOptions(host, "https://relay/m1", list),
	);
	const unsubscribe = observer.subscribe(() => {});
	await intervals(0);
	const first = observer.getCurrentResult().data;

	await intervals(1);
	expect(observer.getCurrentResult().data).toBe(first);

	name = "Fix login redirect";
	await intervals(1);
	expect(observer.getCurrentResult().data?.[0]?.name).toBe(
		"Fix login redirect",
	);
	unsubscribe();
	client.clear();
});
