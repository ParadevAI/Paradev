import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../../context";
import { environmentsSecretsSet } from "./set";

function fakeContext() {
	const set: unknown[] = [];
	const ctx = {
		organizationId: "org",
		api: {
			environment: {
				list: { query: async () => [{ id: "env", name: "Kiet" }] },
				secrets: {
					set: {
						mutate: async (input: unknown) => {
							set.push(input);
						},
					},
				},
			},
		},
	} as unknown as ToolContext;
	return { ctx, set };
}

describe("environments_secrets_set", () => {
	test("sets a .env file's variables and skips the ones workspaces cannot get", async () => {
		const { ctx, set } = fakeContext();
		const input = environmentsSecretsSet.input.parse({
			envFile: "PORT=3000\nDATABASE_URL=postgres://x\n",
		});
		const output = await environmentsSecretsSet.run(input, ctx);
		expect(set).toEqual([
			{
				environmentId: "env",
				key: "DATABASE_URL",
				value: "postgres://x",
				sensitive: true,
			},
		]);
		expect(output.keys).toEqual(["DATABASE_URL"]);
		expect(output.skipped.map((entry) => entry.key)).toEqual(["PORT"]);
	});

	test("refuses a key without a value", async () => {
		const { ctx, set } = fakeContext();
		await expect(
			environmentsSecretsSet.run(
				environmentsSecretsSet.input.parse({ key: "TOKEN" }),
				ctx,
			),
		).rejects.toThrow("No value given for TOKEN");
		expect(set).toEqual([]);
	});
});
