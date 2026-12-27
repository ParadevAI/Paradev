import { describe, expect, test } from "bun:test";
import { sameRepository } from "./sameRepository";

describe("sameRepository", () => {
	test("ignores case, a trailing slash and .git, as the boot runner does; an empty origin matches nothing", () => {
		const url = "https://github.com/ParadevAI/Paradev.git";
		expect(sameRepository("https://github.com/paradevai/paradev\n", url)).toBe(
			true,
		);
		expect(sameRepository("https://github.com/paradevai/other.git", url)).toBe(
			false,
		);
		expect(sameRepository("", "")).toBe(false);
	});
});
