import { afterAll, afterEach, describe, expect, it } from "bun:test";
import {
	getEventBus,
	peekEventBusConnectionStatus,
} from "@superset/workspace-client";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { nativeWebGlobals } from "~/test-setup";
import { useReconnectWhenWoken } from "./useReconnectWhenWoken";

const domEvents = {
	Event: globalThis.Event,
	MessageEvent: globalThis.MessageEvent,
};
Object.assign(globalThis, {
	Event: nativeWebGlobals.Event,
	MessageEvent: nativeWebGlobals.MessageEvent,
});
afterAll(() => {
	Object.assign(globalThis, domEvents);
});

const cleanups: Array<() => void> = [];
afterEach(() => {
	cleanup();
	for (const fn of cleanups.splice(0)) fn();
});

describe("useReconnectWhenWoken", () => {
	it("redials only the boxes whose row moved from asleep to awake", async () => {
		const gate = Bun.serve({
			port: 0,
			fetch: () => new Response(null, { status: 410 }),
		});
		cleanups.push(() => gate.stop(true));
		const targets = [
			{ workspaceId: "a", url: `http://localhost:${gate.port}` },
			{ workspaceId: "b", url: `http://127.0.0.1:${gate.port}` },
		];
		for (const { url } of targets) {
			cleanups.push(getEventBus(url, () => "tok").retain());
		}
		const state = (url: string) => peekEventBusConnectionStatus(url)?.state;
		await waitFor(() => {
			for (const { url } of targets) expect(state(url)).toBe("reconnecting");
		});

		const { rerender } = renderHook(
			({ rows }) => useReconnectWhenWoken(rows, targets),
			{
				initialProps: {
					rows: [
						{ id: "a", status: "asleep" },
						{ id: "b", status: "awake" },
					],
				},
			},
		);
		rerender({
			rows: [
				{ id: "a", status: "awake" },
				{ id: "b", status: "awake" },
			],
		});

		expect(state(targets[0].url)).toBe("connecting");
		expect(state(targets[1].url)).toBe("reconnecting");
	});
});
