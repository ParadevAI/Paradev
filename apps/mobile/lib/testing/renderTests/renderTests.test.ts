import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

const MOBILE_DIR = join(import.meta.dir, "../../..");
const SOURCE_DIRS = "{components,hooks,lib,screens}";

// Module mocks last for the whole process, so a mocked react-native would reach the other files.
test("every *.render-test.tsx passes in its own process", async () => {
	const files = await Array.fromAsync(
		new Glob(`${SOURCE_DIRS}/**/*.render-test.tsx`).scan(MOBILE_DIR),
	);
	expect(files).not.toBeEmpty();
	const run = Bun.spawn(
		[
			process.execPath,
			"test",
			"--parallel",
			...files.map((file) => `./${file}`),
		],
		{ cwd: MOBILE_DIR, stdout: "ignore", stderr: "pipe" },
	);
	const output = await run.stderr.text();
	expect(await run.exited, output).toBe(0);
});
