import { expect, test } from "bun:test";
import {
	emptySnapshot,
	type SessionSnapshot,
	withStoredHistory,
} from "@superset/chat/core";
import { pagedHistory } from "./pagedHistory";

/** Messages `from`..`to`, all events up to `to` seen. */
function messages(from: number, to: number, whole = true): SessionSnapshot {
	const items = new Map();
	for (let seq = from; seq <= to; seq += 1) {
		const item = { id: `m${seq}`, kind: "agent_message", text: "" };
		items.set(item.id, { turnId: "t1", item });
	}
	const cursor = whole ? { epoch: "e1", seq: to } : null;
	return { ...emptySnapshot(), items, cursor };
}

const NOTHING = emptySnapshot();
const live = {
	status: "ready" as const,
	hasOlder: true,
	loadOlder: async () => true,
	history: "loaded" as const,
	retryHistory: () => {},
};
const stored = {
	hasOlder: true,
	loadOlder: async () => true,
	truncated: false,
	failed: false,
	retrying: false,
	retry: () => {},
};

test.each([
	["the box has sent nothing", "loading", NOTHING, "stored"],
	["the live chat starts before the stored rows", "ready", [1, 9], "live"],
	["the live chat starts where they do", "ready", [5, 9], "live"],
	["the stored rows go further back", "ready", [7, 9], "stored"],
	["the phone kept the whole chat", "loading", [1, 9], "live"],
	["the phone kept a part of the chat", "loading", [7, 9, false], "stored"],
	["that part starts where they do", "loading", [5, 9, false], "stored"],
] as const)("older pages when %s", (_, status, range, source) => {
	const snapshot = Array.isArray(range)
		? messages(range[0], range[1], range[2] ?? true)
		: range;
	const shown = withStoredHistory(messages(5, 9), snapshot);
	expect(
		pagedHistory(shown, { ...live, status, snapshot }, stored).loadOlder,
	).toBe(source === "live" ? live.loadOlder : stored.loadOlder);
});

test("a failed stored read shows only until the live chat has loaded", () => {
	const failed = { ...stored, hasOlder: false, failed: true };
	const waiting = { ...live, status: "loading" as const, snapshot: NOTHING };
	expect(pagedHistory(NOTHING, waiting, failed)).toMatchObject({
		history: "failed",
		retryHistory: stored.retry,
	});
	expect(
		pagedHistory(NOTHING, waiting, { ...failed, retrying: true }).history,
	).toBe("retrying");
	expect(
		pagedHistory(NOTHING, { ...live, snapshot: NOTHING }, failed).history,
	).toBe("loaded");
});
