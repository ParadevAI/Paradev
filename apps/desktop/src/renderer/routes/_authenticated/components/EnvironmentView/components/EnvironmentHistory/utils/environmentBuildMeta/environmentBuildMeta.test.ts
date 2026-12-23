import { describe, expect, test } from "bun:test";
import { buildErrorHint } from "./environmentBuildMeta";

describe("buildErrorHint", () => {
	test("explains a hard link across /workspace and home", () => {
		const error =
			"[install] exited with 1:\ncp: cannot create hard link 'a' to 'b': Invalid cross-device link";
		expect(buildErrorHint(error)?.message).toContain("cp -a");
	});

	test("has nothing for other output", () => {
		expect(buildErrorHint("[install] exited with 2:\nboom")).toBeNull();
	});
});
