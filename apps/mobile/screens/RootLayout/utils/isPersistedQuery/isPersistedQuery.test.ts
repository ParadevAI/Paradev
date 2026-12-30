import { expect, test } from "bun:test";
import { isPersistedQuery } from "./isPersistedQuery";

test("the chat setting a launch waits on and the gate origin are kept, a sandbox credential is not", () => {
	expect(isPersistedQuery(["cloud", "userSettings", "get"])).toBe(true);
	expect(isPersistedQuery(["cloud", "cloudWorkspace", "gateOrigin"])).toBe(
		true,
	);
	expect(isPersistedQuery(["cloud", "sandbox-access", "ws-1"])).toBe(false);
});

test("a cloud workspace's chat list is kept, its transcripts are not", () => {
	const kept = (name: string) =>
		isPersistedQuery(["cloud", "chatHistory", name, "id"]);
	expect(kept("ofWorkspace")).toBe(true);
	expect(kept("newestPage")).toBe(false);
	expect(kept("snapshot")).toBe(false);
});
