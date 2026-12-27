import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { installStandaloneCliShim } from "./cli-shim";

test("a machine with only the CLI gets the command the agent wrappers call", () => {
	const root = mkdtempSync(join(tmpdir(), "it's a cli-"));
	const binDir = join(root, "home", "bin");
	const node = join(root, "lib", "node");
	const shim = join(binDir, "superset");
	try {
		installStandaloneCliShim(node, binDir);
		expect(() => readFileSync(shim)).toThrow();

		mkdirSync(join(root, "bin"));
		writeFileSync(join(root, "bin", "superset-host"), "");
		writeFileSync(join(root, "bin", "superset"), '#!/bin/sh\necho "cli $*"\n', {
			mode: 0o755,
		});
		installStandaloneCliShim(node, binDir);
		expect(execFileSync(shim, ["auth", "token"], { encoding: "utf8" })).toBe(
			"cli auth token\n",
		);

		writeFileSync(shim, "the desktop app's shim");
		installStandaloneCliShim(node, binDir);
		expect(readFileSync(shim, "utf8")).toBe("the desktop app's shim");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
