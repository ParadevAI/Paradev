import { afterAll, afterEach, expect, test } from "bun:test";
import type { SessionClient } from "@superset/chat/client";
import { prefetchChatSession, useChatSession } from "@superset/chat/react";
// React keeps the timers it loads with; loaded after registerDom, they die with this file's window.
import "react-dom/client";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import { withSeedAttempts } from "./withSeedAttempts";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);

afterEach(cleanup);

const cursor = { epoch: "e", seq: 1 };
const answer = {
	session: { status: "idle", harness: "claude", epoch: "e" },
	cursor,
};
const page = {
	ok: true,
	envelopes: [
		{
			cursor,
			ts: 1,
			event: {
				type: "item",
				item: { id: "m", kind: "user_message", turnId: null, content: [] },
			},
		},
	],
	nextBefore: null,
};

type Fake = Partial<Record<keyof SessionClient, unknown>>;

/** A host too old for outlines, unless `overrides` says otherwise. */
function open(sessionId: string, overrides: Fake = {}) {
	let attempts = 0;
	const waits: { run: () => void; ms: number }[] = [];
	const streams: ((status: "open" | "closed") => void)[] = [];
	const client = withSeedAttempts(
		{
			sessionId,
			getOutline: async () => ({ ok: false }),
			getSession: async () => answer,
			getItems: async () => page,
			subscribe: (options: { onStatusChange: (status: string) => void }) => {
				streams.push(options.onStatusChange);
				return { close: () => {}, cursor: () => null };
			},
			...overrides,
		} as unknown as SessionClient,
		() => {
			attempts += 1;
		},
	);
	const view = renderHook(
		(props: { hostReady: boolean }) =>
			useChatSession({
				client,
				hostReady: props.hostReady,
				wait: (run, ms) => {
					const entry = { run, ms };
					waits.push(entry);
					return () => waits.splice(waits.indexOf(entry), 1);
				},
			}),
		{ initialProps: { hostReady: false } },
	);
	return { view, waits, streams, attempts: () => attempts };
}

test("a load over HTTP is one try, with its fallback reads and its stream", async () => {
	const { view, streams, attempts } = open("http");
	await waitFor(() => expect(view.result.current.status).toBe("ready"));
	expect(streams).toHaveLength(1);
	expect(attempts()).toBe(1);
});

test("each resume from the cached copy is a try, also after a read that led nowhere", async () => {
	await prefetchChatSession({
		sessionId: "cached",
		getOutline: async () => ({ ok: false }),
		getItems: async () => page,
	} as unknown as SessionClient);
	let failOutline = (_: Error) => {};
	const { view, waits, streams, attempts } = open("cached", {
		getOutline: () =>
			new Promise((_, reject) => {
				failOutline = reject;
			}),
	});
	const run = (ms?: number) => {
		const entry = waits.find((wait) => ms === undefined || wait.ms === ms);
		if (!entry) throw new Error(`nothing waits ${ms} ms`);
		waits.splice(waits.indexOf(entry), 1);
		entry.run();
	};
	expect(attempts()).toBe(1);

	act(() => streams[0]?.("closed"));
	act(() => run());
	expect(attempts()).toBe(2);

	await act(async () => run(0));
	view.rerender({ hostReady: true });
	await act(async () => failOutline(new Error("offline")));
	expect(streams).toHaveLength(2);
	expect(attempts()).toBe(3);
});
