import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { pluginManifestSchema } from "./manifest-schema";

const openai = { interface: { displayName: "Acme" } };

describe("pluginManifestSchema extensions", () => {
	test("keeps another client's namespace and does not need superset", () => {
		const parsed = pluginManifestSchema.parse({
			name: "acme",
			version: "1.0.0",
			extensions: { "com.openai": openai },
		});
		expect(parsed.extensions?.["com.openai"]).toEqual(openai);
	});

	test("refuses a namespace that is not an object", () => {
		const parsed = pluginManifestSchema.safeParse({
			name: "acme",
			version: "1.0.0",
			extensions: { "com.openai": "acme" },
		});
		expect(parsed.success).toBe(false);
	});

	test("accepts the bundled paradev manifest", () => {
		const file = path.resolve(
			import.meta.dir,
			"../../../../plugins/paradev/plugin.json",
		);
		const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
		expect(pluginManifestSchema.safeParse(manifest).success).toBe(true);
	});
});
