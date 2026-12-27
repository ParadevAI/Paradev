import { describe, expect, test } from "bun:test";
import { sessionsListed } from "./sessionsListed";

describe("sessionsListed", () => {
	test.each([
		[
			"not answered yet",
			{ ready: false, failed: false, empty: true, settling: false },
			false,
		],
		[
			"failed",
			{ ready: true, failed: true, empty: false, settling: false },
			false,
		],
		[
			"empty just after a wake",
			{ ready: true, failed: false, empty: true, settling: true },
			false,
		],
		[
			"sessions just after a wake",
			{ ready: true, failed: false, empty: false, settling: true },
			true,
		],
		[
			"empty on an awake box",
			{ ready: true, failed: false, empty: true, settling: false },
			true,
		],
	] as const)("%s", (_, input, listed) => {
		expect(sessionsListed(input)).toBe(listed);
	});
});
