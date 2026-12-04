import { describe, expect, test } from "bun:test";
import { formatOutput } from "@superset/cli-framework";
import tokenCommand from "./command";

function invoke(bearer: string) {
	return tokenCommand.run({
		ctx: { bearer, config: {} } as never,
		args: {} as never,
		options: {} as never,
		signal: new AbortController().signal,
	});
}

describe("auth token", () => {
	test("prints only the bearer, even in agent JSON mode", async () => {
		const result = await invoke("session-jwt");
		expect(formatOutput(result, undefined, { json: true, quiet: false })).toBe(
			"session-jwt",
		);
	});

	test("fails when signed out instead of printing an empty token", async () => {
		await expect(invoke("")).rejects.toThrow("Not signed in");
	});
});
