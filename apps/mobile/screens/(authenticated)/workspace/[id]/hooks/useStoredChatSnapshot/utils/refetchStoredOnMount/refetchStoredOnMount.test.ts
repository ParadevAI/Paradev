import { expect, test } from "bun:test";
import { refetchStoredOnMount } from "./refetchStoredOnMount";

test("a copy read before the screen opened is read again", () => {
	expect(refetchStoredOnMount(900, 1_000)).toBe("always");
});

test("a copy read after the screen opened is not read again", () => {
	expect(refetchStoredOnMount(1_200, 1_000)).toBe(false);
});
