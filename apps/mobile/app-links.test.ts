import { expect, test } from "bun:test";

test("app links open from the web host and its twin on the other root domain", () => {
	const result = Bun.spawnSync(
		[
			process.execPath,
			"--eval",
			`import assert from "node:assert/strict";
			import appConfig from "./app.config.ts";
			const { ios, android } = appConfig({ config: {} });
			assert.deepEqual(ios.associatedDomains, ["applinks:app.paradev.com", "applinks:app.superset.sh"]);
			assert.deepEqual(
				new Set(android.intentFilters[0].data.map((entry) => entry.host)),
				new Set(["app.paradev.com", "app.superset.sh"]),
			);`,
		],
		{
			cwd: import.meta.dir,
			env: {
				PATH: process.env.PATH,
				MOBILE_EAS_BUILD: "1",
				EXPO_PUBLIC_WEB_URL: "https://app.paradev.com",
			},
		},
	);
	expect(result.stderr.toString()).toBe("");
	expect(result.exitCode).toBe(0);
});
