import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

// Guards the bun patches on @vercel/sandbox and @vercel/drives (patches/README.md).
// patchedDependencies is keyed to an exact version, so a bump silently drops
// the patch, and the SDK then fails to import under Bun. If this fails after
// a bump, re-create the patch per patches/README.md; do NOT delete the test.
const sandboxEntry = createRequire(import.meta.url).resolve("@vercel/sandbox");
const apiClientDir = join(dirname(sandboxEntry), "api-client");
const drivesApiClientDir = join(
	dirname(createRequire(sandboxEntry).resolve("@vercel/drives")),
	"api-client",
);

test.each([
	join(apiClientDir, "base-client.js"),
	join(apiClientDir, "base-client.cjs"),
	join(drivesApiClientDir, "base-client.js"),
])("%s loads undici from the package, not Bun's built-in", (file) => {
	const source = readFileSync(file, "utf8");
	expect(source).toContain('"undici/index.js"');
	expect(source).not.toContain('"undici"');
});

test("the SDK imports under Bun", async () => {
	const { Sandbox } = await import("@vercel/sandbox");
	expect(typeof Sandbox.get).toBe("function");
});
