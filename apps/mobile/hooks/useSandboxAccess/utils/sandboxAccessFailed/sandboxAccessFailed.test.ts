import { expect, test } from "bun:test";
import { sandboxAccessFailed } from "./sandboxAccessFailed";

test("a box never addressed, or never woken after its retries, stays failed while it retries", () => {
	const retrying = { data: undefined, errorUpdateCount: 1, isError: false };
	const woken = { data: { url: "u" }, errorUpdateCount: 0 };
	expect(sandboxAccessFailed(retrying, woken, false)).toBe(true);
	expect(
		sandboxAccessFailed(
			{ data: { url: "u" }, errorUpdateCount: 1 },
			woken,
			false,
		),
	).toBe(false);
	expect(
		sandboxAccessFailed({ data: undefined, errorUpdateCount: 0 }, woken, true),
	).toBe(true);
	expect(
		sandboxAccessFailed(
			{ data: { url: "u" }, errorUpdateCount: 0 },
			{ data: undefined, errorUpdateCount: 1 },
			false,
		),
	).toBe(true);
});
