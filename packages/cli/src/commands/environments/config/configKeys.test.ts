import { describe, expect, test } from "bun:test";
import { parseProjectConfig } from "@superset/shared/project-config";
import type { ApiClient } from "../../../lib/api-client";
import { changeKey, keyValue, storedConfig, withKey } from "./configKeys";

const stored = storedConfig(
	'[install]\nrun = "bun install"\n\n[mcp]\nallow = ["linear@superset"]\n',
);

function configOf(text: string | null) {
	const parsed = parseProjectConfig(text ?? "");
	if (!parsed.ok) throw new Error("invalid");
	return parsed.config;
}

describe("configKeys", () => {
	test("reads a dotted key", () => {
		expect(keyValue(stored, "mcp.allow")).toEqual(["linear@superset"]);
	});

	test("refuses a key no config can have", () => {
		expect(() => keyValue(stored, "constructor.__proto__")).toThrow(
			"not a config key",
		);
	});

	test("sets a nested key and keeps the others", () => {
		const config = configOf(withKey(stored, "terminals.dev.run", ["bun dev"]));
		expect(config.terminals?.dev?.run).toBe("bun dev");
		expect(config.install?.run).toBe("bun install");
	});

	test("takes the first value the schema accepts", () => {
		expect(
			configOf(withKey(stored, "install.run", [true, "true"])).install?.run,
		).toBe("true");
	});

	test("refuses a value the schema rejects", () => {
		expect(() => withKey(stored, "mcp.allow", [["linear"]])).toThrow(
			"Cannot change mcp.allow",
		);
	});

	test("unset drops tables left empty, and clears an empty config", () => {
		const config = configOf(withKey(stored, "mcp.allow", [undefined]));
		expect(config.mcp).toBeUndefined();
		expect(
			withKey(storedConfig("[mcp]\nenabled = false\n"), "mcp.enabled", [
				undefined,
			]),
		).toBeNull();
	});

	test("sends the stored text as expectedConfig", async () => {
		const id = "00000000-0000-4000-8000-000000000001";
		const text = '[install]\nrun = "bun install" # kept as typed\n';
		const sent: unknown[] = [];
		const api = {
			environment: {
				list: { query: async () => [{ id, name: "main", config: text }] },
				update: {
					mutate: async (input: unknown) => {
						sent.push(input);
						return input;
					},
				},
			},
		} as unknown as ApiClient;
		await changeKey({
			api,
			organizationId: "org",
			environment: id,
			key: "mcp.enabled",
			values: [false],
		});
		expect(sent).toEqual([
			{
				id,
				config: '[install]\nrun = "bun install"\n\n[mcp]\nenabled = false\n',
				expectedConfig: text,
			},
		]);
	});
});
