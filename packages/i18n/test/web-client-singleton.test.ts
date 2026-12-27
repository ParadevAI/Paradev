import { describe, expect, test } from "bun:test";
import { join, resolve } from "node:path";

// The web I18nProvider renders from its own instance built from the server
// catalog and never activates the `@superset/i18n` singleton, so a web client
// component that reads the singleton stays English. Use useLingui() instead.
const REPO_ROOT = resolve(import.meta.dir, "../../..");
const WEB_SRC = join(REPO_ROOT, "apps/web/src");
const CLIENT_COMPONENT = /^\s*["']use client["']/m;
const IMPORTS_SINGLETON =
	/^import\s*(?:\{[^}]*\bi18n\b[^}]*\}|\*\s*as\s+\w+)\s*from\s*["']@superset\/i18n["']/m;

describe("web client components", () => {
	test("do not read the i18n singleton", async () => {
		const offenders: string[] = [];
		const glob = new Bun.Glob("**/*.{ts,tsx}");
		for await (const file of glob.scan({ cwd: WEB_SRC })) {
			const source = await Bun.file(join(WEB_SRC, file)).text();
			if (CLIENT_COMPONENT.test(source) && IMPORTS_SINGLETON.test(source)) {
				offenders.push(`apps/web/src/${file}`);
			}
		}
		expect(offenders).toEqual([]);
	});
});
