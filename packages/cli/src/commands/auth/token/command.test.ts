import { describe, expect, spyOn, test } from "bun:test";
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
	test("trades an API key for a token, because the router takes no key as a bearer", async () => {
		const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({ token: "a.b.c" }),
		);
		try {
			expect(await invoke("sk_live_auth_token_test")).toEqual({ raw: "a.b.c" });
		} finally {
			fetchSpy.mockRestore();
		}
	});

	test("prints only the bearer, even in agent JSON mode", async () => {
		const result = await invoke("session-jwt");
		expect(formatOutput(result, undefined, { json: true, quiet: false })).toBe(
			"session-jwt",
		);
	});

	test("fails when signed out instead of printing an empty token", async () => {
		await expect(invoke("")).rejects.toThrow(
			"Not signed in. Run `paradev auth login`.",
		);
	});
});
