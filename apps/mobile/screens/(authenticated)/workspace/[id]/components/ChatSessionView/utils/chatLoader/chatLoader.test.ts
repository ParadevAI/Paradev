import { expect, test } from "bun:test";
import {
	emptySnapshot,
	reduceMany,
	storedEnvelopes,
	withStoredHistory,
} from "@superset/chat/core";
import type { DurableEvent } from "@superset/chat/protocol";
import { chatLoader } from "./chatLoader";

test("rows show once drawn, whatever is still loading; a fresh chat has nothing to load", () => {
	const row = (rows: number, drawn: boolean, loading: boolean) =>
		chatLoader({ rows, drawn, shown: false, loading });
	expect(row(0, true, true)).toEqual({
		hidden: false,
		empty: true,
		loading: true,
	});
	expect(row(3, false, false)).toEqual({
		hidden: true,
		empty: true,
		loading: true,
	});
	expect(row(3, true, true)).toEqual({
		hidden: false,
		empty: false,
		loading: true,
	});
	expect(
		chatLoader({
			rows: 0,
			drawn: true,
			shown: false,
			loading: true,
			fresh: true,
		}),
	).toEqual({ hidden: false, empty: true, loading: false });
	expect(
		chatLoader({
			rows: 0,
			drawn: true,
			shown: true,
			loading: true,
			fresh: true,
		}),
	).toEqual({ hidden: false, empty: true, loading: true });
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
			drawn: true,
			shown: false,
			loading: true,
		}),
	).toEqual({ hidden: false, empty: false, loading: true });
});
