import { expect, test } from "bun:test";
import { isPersistedQuery } from "./isPersistedQuery";

test("the chat setting a launch waits on is kept, a sandbox credential is not", () => {
	expect(isPersistedQuery(["cloud", "userSettings", "get"])).toBe(true);
	expect(isPersistedQuery(["cloud", "sandbox-access", "ws-1"])).toBe(false);
});
