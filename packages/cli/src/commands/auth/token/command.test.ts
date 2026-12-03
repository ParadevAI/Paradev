import { describe, expect, test } from "bun:test";
import tokenCommand from "./command";

function invoke(bearer: string) {
	return tokenCommand.run({
		ctx: { bearer, config: {} } as never,
		args: {} as never,
		options: {} as never,
		signal: new AbortController().signal,
	}) as Promise<{ data: { token: string }; message: string }>;
}

describe("auth token", () => {
	test("prints only the bearer, so a key helper can read all of stdout", async () => {
		const result = await invoke("session-jwt");
		expect(result.message).toBe("session-jwt");
	});

	test("fails when signed out instead of printing an empty token", async () => {
		await expect(invoke("")).rejects.toThrow("Not signed in");
	});
});
