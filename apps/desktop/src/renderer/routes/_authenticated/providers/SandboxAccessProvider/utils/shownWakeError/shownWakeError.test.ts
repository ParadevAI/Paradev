import { expect, test } from "bun:test";
import { shownWakeError } from "./shownWakeError";

test("keeps the last wake error while a retry runs, and drops it once a wake settles without one", () => {
	const failed = new Error("Failed to fetch");
	expect(shownWakeError(null, failed, false)).toBe(failed);
	expect(shownWakeError(failed, null, true)).toBe(failed);
	expect(shownWakeError(failed, null, false)).toBeNull();
	expect(shownWakeError(null, null, true)).toBeNull();
});
