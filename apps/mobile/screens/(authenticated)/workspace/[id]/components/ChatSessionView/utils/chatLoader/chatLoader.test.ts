import { expect, test } from "bun:test";
import {
	emptySnapshot,
	reduceMany,
	storedEnvelopes,
	withStoredHistory,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { chatLoader } from "./chatLoader";

test("the loader shows over an empty chat that is loading", () => {
	expect(chatLoader({ rows: 0, shown: false, loading: true })).toEqual({
		empty: true,
		loading: true,
	});
});

test("a chat with rows is not empty while it loads", () => {
	expect(chatLoader({ rows: 3, shown: false, loading: true })).toEqual({
		empty: false,
		loading: true,
	});
});

test("a fresh chat has nothing to load before its first rows", () => {
	expect(
		chatLoader({ rows: 0, shown: false, loading: true, fresh: true }),
	).toEqual({ empty: true, loading: false });
});

test("a fresh chat whose rows showed loads again like any chat", () => {
	expect(
		chatLoader({ rows: 0, shown: true, loading: true, fresh: true }),
	).toEqual({ empty: true, loading: true });
});

test("stored history with the host not answering yet shows its rows and no loader", () => {
	const stored = reduceMany(
		emptySnapshot(),
		storedEnvelopes("c1", "e1", [
			{
				seq: 1,
				event: {
					type: "item",
					turnId: "t1",
					item: { id: "m1", kind: "agent_message", text: "hi", startedAtMs: 1 },
				} as DurableEvent,
			},
		]),
	);
	const shown = withStoredHistory(stored, emptySnapshot());
	expect(
		chatLoader({
			rows: shown.items.size,
			shown: false,
			loading: true,
		}),
	).toEqual({ empty: false, loading: true });
});
