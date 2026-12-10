import { expect, test } from "bun:test";
import { sandboxAccessFailed } from "./sandboxAccessFailed";

test("a box never addressed stays failed while its address query retries", () => {
	const retrying = { data: undefined, errorUpdateCount: 1, isError: false };
	expect(sandboxAccessFailed(retrying, false)).toBe(true);
	expect(
		sandboxAccessFailed({ data: { url: "u" }, errorUpdateCount: 1 }, false),
	).toBe(false);
	expect(
		sandboxAccessFailed({ data: undefined, errorUpdateCount: 0 }, true),
	).toBe(true);
});
