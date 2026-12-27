import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import {
	environmentManager,
	QueriesObserver,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import type { HostWorkspaceRow } from "@/lib/host-service/client";
import {
	combineHostWorkspaces,
	getHostWorkspacesQueryKey,
	getHostWorkspacesQueryPrefix,
	hostWorkspacesQueryOptions,
	ownWorkspaceRefetchInterval,
	removeCachedWorkspace,
	WORKSPACES_REFETCH_INTERVAL_MS,
} from "./hostWorkspacesQuery";

const host = (isOnline: boolean) => ({
	organizationId: "org",
	machineId: "m1",
	isOnline,
});
const rows = [{ id: "w1", hostId: "m1" }] as unknown as HostWorkspaceRow[];
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("useHostsWorkspaces queries", () => {
	test("a host that dies mid-refetch keeps its rows once it reads offline", async () => {
		const client = new QueryClient();
		let reject: (error: Error) => void = () => {};
		let dead = false;
		const list = () =>
			dead
				? new Promise<HostWorkspaceRow[]>((_, fail) => {
						reject = fail;
					})
				: Promise.resolve(rows);
		const queries = (online: boolean) => [
			{
				...hostWorkspacesQueryOptions(
					host(online),
					"https://relay/m1",
					list,
					true,
				),
				retryDelay: 0,
			},
		];
		const observer = new QueriesObserver(client, queries(true));
		const unsubscribe = observer.subscribe(() => {});
		await tick();

		dead = true;
		void client.refetchQueries({ queryKey: queries(true)[0]?.queryKey });
		await tick();
		observer.setQueries(queries(false));
		reject(new Error("relay timeout"));
		await tick();
		reject(new Error("relay timeout"));
		await tick();

		const byHost = combineHostWorkspaces(
			[host(false)],
			observer.getCurrentResult(),
		);
		expect(byHost.get("m1")?.workspaces.map((row) => row.id)).toEqual(["w1"]);
		expect(byHost.get("m1")?.workspaces[0]?.hostReachable).toBe(false);
		unsubscribe();
	});

	test("an online host that errored with nothing cached failed, one with a cache did not", () => {
		const failed = combineHostWorkspaces(
			[host(true)],
			[{ data: undefined, isError: true, isSuccess: false }],
		);
		const cached = combineHostWorkspaces(
			[host(true)],
			[{ data: rows, isError: true, isSuccess: false }],
		);
		expect(failed.get("m1")?.failed).toBe(true);
		expect(cached.get("m1")?.failed).toBe(false);
	});
});

describe("combineHostWorkspaces", () => {
	test("keeps only the host's own rows", () => {
		const byHost = combineHostWorkspaces(
			[host(true)],
			[
				{
					data: [
						{ id: "own", hostId: "m1" },
						{ id: "foreign", hostId: "m2" },
					] as unknown as HostWorkspaceRow[],
					isError: false,
					isSuccess: true,
				},
			],
		);
		expect(byHost.get("m1")?.workspaces.map((row) => row.id)).toEqual(["own"]);
	});
});

describe("getHostWorkspacesQueryKey", () => {
	test("one machine in two organizations gets two cache entries", () => {
		expect(getHostWorkspacesQueryKey("m1", "org-a")).not.toEqual(
			getHostWorkspacesQueryKey("m1", "org-b"),
		);
	});

	test("the machine prefix covers every organization's key", () => {
		const prefix = getHostWorkspacesQueryPrefix("m1");
		expect(
			getHostWorkspacesQueryKey("m1", "org-a").slice(0, prefix.length),
		).toEqual([...prefix]);
	});
});

describe("polling", () => {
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
			hostWorkspacesQueryOptions(host(true), "https://relay/m1", list),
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

	test("a quick return reuses a successful list but invalidation still refreshes it", async () => {
		const client = new QueryClient();
		let calls = 0;
		const list = async () => {
			calls++;
			return rows;
		};
		const options = (visible: boolean) =>
			hostWorkspacesQueryOptions(host(true), "https://relay/m1", list, visible);
		const home = new QueryObserver(client, options(true));
		const unsubscribe = home.subscribe(() => {});
		await intervals(0);
		home.setOptions(options(false));
		home.setOptions(options(true));
		await intervals(0);
		expect(calls).toBe(1);
		home.setOptions(options(false));
		await client.invalidateQueries({ queryKey: options(true).queryKey });
		home.setOptions(options(true));
		await intervals(0);
		expect(calls).toBe(2);
		unsubscribe();
		client.clear();
	});

	test("a covered Home stops listing workspaces and lists them at once when uncovered", async () => {
		const client = new QueryClient();
		let calls = 0;
		const list = async () => {
			calls++;
			return rows;
		};
		const options = (polling: boolean) =>
			hostWorkspacesQueryOptions(host(true), "https://relay/m1", list, polling);
		const home = new QueryObserver(client, options(true));
		const unsubscribe = home.subscribe(() => {});
		await intervals(0);
		expect(calls).toBe(1);

		home.setOptions(options(false));
		await intervals(3);
		expect(calls).toBe(1);

		home.setOptions(options(true));
		await intervals(0);
		expect(calls).toBe(2);
		unsubscribe();
		client.clear();
	});

	test("an open workspace refreshes only the host that serves it", () => {
		const query = (data: HostWorkspaceRow[]) => ({ state: { data } });
		expect(ownWorkspaceRefetchInterval("w1", true)(query(rows))).toBe(
			WORKSPACES_REFETCH_INTERVAL_MS,
		);
		expect(ownWorkspaceRefetchInterval("w2", true)(query(rows))).toBe(false);
		expect(ownWorkspaceRefetchInterval("w1", false)(query(rows))).toBe(false);
	});
});

test("a pending host list cannot restore an optimistically deleted workspace", async () => {
	const client = new QueryClient();
	const queryKey = getHostWorkspacesQueryKey("m1", "org");
	client.setQueryData(queryKey, rows);
	let respond: (value: HostWorkspaceRow[]) => void = () => {};
	const pending = new Promise<HostWorkspaceRow[]>((resolve) => {
		respond = resolve;
	});
	const response = client
		.fetchQuery({ queryKey, queryFn: () => pending })
		.catch(() => undefined);
	removeCachedWorkspace(client, "m1", "w1");
	respond(rows);
	await response;
	expect(client.getQueryData(queryKey)).toEqual([]);
	client.clear();
});

test("deleting a workspace leaves unrelated list reads on the same machine alone", async () => {
	const client = new QueryClient();
	const unrelated = [{ ...rows[0], id: "w2" }] as HostWorkspaceRow[];
	client.setQueryData(getHostWorkspacesQueryKey("m1", "org"), rows);
	const other = getHostWorkspacesQueryKey("m1", "other");
	const read = client.fetchQuery({
		queryKey: other,
		queryFn: async () => unrelated,
	});
	removeCachedWorkspace(client, "m1", "w1");
	await expect(read).resolves.toEqual(unrelated);
	client.clear();
});

test("an older poll cannot restore a deleted workspace in another organization", async () => {
	const client = new QueryClient();
	const current = getHostWorkspacesQueryKey("m1", "org");
	const other = getHostWorkspacesQueryKey("m1", "other");
	client.setQueryData(current, rows);
	client.setQueryData(other, rows);
	const poll = client
		.fetchQuery({ queryKey: other, queryFn: async () => rows })
		.catch(() => undefined);
	removeCachedWorkspace(client, "m1", "w1");
	await poll;
	expect(client.getQueryData(current)).toEqual([]);
	expect(client.getQueryData(other)).toEqual([]);
	client.clear();
});
