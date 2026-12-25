import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Guards the expo-web-browser bun patch (patches/README.md). Without it the app
// can crash when the sign-in browser closes. If this fails after a bump, check
// whether upstream keeps the session before you re-apply the patch.
test("a finished sign-in session is kept while its browser closes", () => {
	const source = readFileSync(
		join(
			import.meta.dir,
			"node_modules/expo-web-browser/ios/WebAuthSession.swift",
		),
		"utf8",
	);
	expect(source).toContain("private func finish(with result:");
	expect(source).not.toMatch(/authSession\s*=\s*nil/);
});
