import { expect, test } from "bun:test";
import { sandboxUnreachableShown } from "./sandboxUnreachableShown";

test("a failed wake shows as unreachable even with a known host; a failed address only without one", () => {
	expect(sandboxUnreachableShown(true, true, true)).toBe(true);
	expect(sandboxUnreachableShown(true, true, false)).toBe(false);
	expect(sandboxUnreachableShown(false, true, false)).toBe(true);
	expect(sandboxUnreachableShown(true, false, false)).toBe(false);
});
