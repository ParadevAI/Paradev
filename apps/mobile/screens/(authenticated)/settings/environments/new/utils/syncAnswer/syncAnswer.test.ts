import { expect, test } from "bun:test";
import { awaitSync } from "../syncPollMs";
import { syncAnswer } from "./syncAnswer";

const now = 60 * 60_000;
const synced = {
	id: "a",
	createdAt: new Date(0),
	lastSyncedAt: new Date(1_000),
};
const installed = {
	id: "b",
	createdAt: new Date(now - 1_000),
	lastSyncedAt: null,
};

test("only a finished sync says that there are no repositories", () => {
	const neverFinished = { ...installed, createdAt: new Date(0) };
	expect(syncAnswer([synced], null, now)).toBe("synced");
	expect(syncAnswer([synced, installed], null, now)).toBe("loading");
	expect(syncAnswer([synced, neverFinished], null, now)).toBe("failed");
});

test("a requested sync answers when it finishes, is refused, or takes too long", () => {
	const sent = awaitSync([synced], now, "sent");
	const syncedAgain = { ...synced, lastSyncedAt: new Date(now + 1) };
	expect(syncAnswer([synced], sent, now)).toBe("loading");
	expect(syncAnswer([synced], sent, sent.until)).toBe("failed");
	expect(syncAnswer([synced], { ...sent, request: "failed" }, now)).toBe(
		"failed",
	);
	expect(syncAnswer([syncedAgain], sent, now + 1)).toBe("synced");
});

test("a visit to GitHub that changed nothing is not a failure", () => {
	const visited = awaitSync([synced], now, null);
	expect(syncAnswer([synced], visited, visited.until)).toBe("synced");
});
