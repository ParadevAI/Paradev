import { describe, expect, test } from "bun:test";
import {
	DEEP_LINK_NAVIGATE_CHANNEL,
	DEEP_LINK_READY_CHANNEL,
} from "shared/deep-link-ipc";
import { createIpcBridge } from "./ipc-bridge";

function fakeIpcRenderer() {
	const sent: unknown[][] = [];
	const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
	return {
		sent,
		listeners,
		emit(channel: string, ...args: unknown[]) {
			for (const l of listeners.get(channel) ?? []) l({ sender: "x" }, ...args);
		},
		send: (channel: string, ...args: unknown[]) => {
			sent.push([channel, ...args]);
		},
		on(channel: string, listener: (...args: unknown[]) => void) {
			const set = listeners.get(channel) ?? new Set();
			set.add(listener);
			listeners.set(channel, set);
		},
		removeListener(channel: string, listener: (...args: unknown[]) => void) {
			listeners.get(channel)?.delete(listener);
		},
	};
}

describe("createIpcBridge", () => {
	test("sends and listens on the allowed channels", () => {
		const ipc = fakeIpcRenderer();
		const bridge = createIpcBridge(ipc);
		const received: string[] = [];
		const listener = (route: string) => {
			received.push(route);
		};

		bridge.on(DEEP_LINK_NAVIGATE_CHANNEL, listener);
		bridge.send(DEEP_LINK_READY_CHANNEL);
		ipc.emit(DEEP_LINK_NAVIGATE_CHANNEL, "/tasks/a");
		bridge.off(DEEP_LINK_NAVIGATE_CHANNEL, listener);
		ipc.emit(DEEP_LINK_NAVIGATE_CHANNEL, "/tasks/b");

		expect(ipc.sent).toEqual([[DEEP_LINK_READY_CHANNEL]]);
		expect(received).toEqual(["/tasks/a"]);
	});

	test("rejects any other channel", () => {
		const ipc = fakeIpcRenderer();
		const bridge = createIpcBridge(ipc) as unknown as {
			send: (c: string) => void;
			on: (c: string, l: () => void) => void;
		};

		expect(() => bridge.send("trpc-electron")).toThrow();
		expect(() => bridge.send(DEEP_LINK_NAVIGATE_CHANNEL)).toThrow();
		expect(() => bridge.on(DEEP_LINK_READY_CHANNEL, () => {})).toThrow();
		expect(ipc.sent).toEqual([]);
		expect(ipc.listeners.size).toBe(0);
	});
});
