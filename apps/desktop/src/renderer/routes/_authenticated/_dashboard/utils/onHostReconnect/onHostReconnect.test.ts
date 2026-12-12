import { expect, test } from "bun:test";
import type {
	HostConnectionState,
	HostConnectionStatus,
} from "@superset/workspace-client";
import { onHostReconnect } from "./onHostReconnect";

function fakeBus(initial: HostConnectionState) {
	let status: HostConnectionStatus = { state: initial, since: 0, probe: null };
	const listeners = new Set<(status: HostConnectionStatus) => void>();
	return {
		getConnectionStatus: () => status,
		subscribeConnectionStatus(
			listener: (status: HostConnectionStatus) => void,
		) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		set(state: HostConnectionState) {
			status = { state, since: 0, probe: null };
			for (const listener of listeners) listener(status);
		},
		listenerCount: () => listeners.size,
	};
}

test("refetches the workspaces of a host each time its bus opens again, not while it stays open", () => {
	const hostA = fakeBus("open");
	const hostB = fakeBus("open");
	const buses: Record<string, ReturnType<typeof fakeBus>> = {
		"https://a": hostA,
		"https://b": hostB,
	};
	const refetched: string[] = [];
	const stop = onHostReconnect(
		[
			{ workspaceId: "ws-1", hostUrl: "https://a" },
			{ workspaceId: "ws-2", hostUrl: "https://b" },
			{ workspaceId: "ws-3", hostUrl: "https://a" },
			{ workspaceId: "ws-4", hostUrl: null },
		],
		(hostUrl) => buses[hostUrl] ?? fakeBus("closed"),
		(workspaceId) => refetched.push(workspaceId),
	);
	expect(hostA.listenerCount()).toBe(1);

	hostA.set("open");
	expect(refetched).toEqual([]);

	hostA.set("reconnecting");
	hostA.set("connecting");
	hostA.set("open");
	expect(refetched).toEqual(["ws-1", "ws-3"]);

	hostB.set("reconnecting");
	hostB.set("open");
	expect(refetched).toEqual(["ws-1", "ws-3", "ws-2"]);

	stop();
	hostA.set("reconnecting");
	hostA.set("open");
	expect(refetched).toEqual(["ws-1", "ws-3", "ws-2"]);
});

test("the first open of a bus that was still connecting counts", () => {
	const bus = fakeBus("connecting");
	const refetched: string[] = [];
	onHostReconnect(
		[{ workspaceId: "ws-1", hostUrl: "https://a" }],
		() => bus,
		(workspaceId) => refetched.push(workspaceId),
	);
	bus.set("open");
	expect(refetched).toEqual(["ws-1"]);
});
