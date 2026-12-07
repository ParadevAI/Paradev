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
	};
}

test("refetches each time the bus opens again after a drop, not while it stays open", () => {
	const bus = fakeBus("open");
	let refetches = 0;
	const stop = onHostReconnect(bus, () => refetches++);

	bus.set("open");
	expect(refetches).toBe(0);

	bus.set("reconnecting");
	bus.set("connecting");
	bus.set("open");
	expect(refetches).toBe(1);

	bus.set("reconnecting");
	bus.set("open");
	expect(refetches).toBe(2);

	stop();
	bus.set("reconnecting");
	bus.set("open");
	expect(refetches).toBe(2);
});

test("the first open of a bus that was still connecting counts", () => {
	const bus = fakeBus("connecting");
	let refetches = 0;
	onHostReconnect(bus, () => refetches++);
	bus.set("open");
	expect(refetches).toBe(1);
});
