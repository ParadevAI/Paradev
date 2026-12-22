import { describe, expect, test } from "bun:test";
import { createClaudeLoginRefresher } from "./claude-login-refresh";

describe("createClaudeLoginRefresher", () => {
	test("runs once per profile until the retry window passes", async () => {
		const runs: Array<string | null> = [];
		const refresh = createClaudeLoginRefresher(async (configDir) => {
			runs.push(configDir);
		}, 1_000);
		expect(await refresh("/home/a/.claude-work", 0)).toBe(true);
		expect(await refresh("/home/a/.claude-work", 500)).toBe(false);
		expect(await refresh(null, 500)).toBe(true);
		expect(await refresh("/home/a/.claude-work", 1_500)).toBe(true);
		expect(runs).toEqual([
			"/home/a/.claude-work",
			null,
			"/home/a/.claude-work",
		]);
	});

	test("a failed run reports false", async () => {
		const refresh = createClaudeLoginRefresher(async () => {
			throw new Error("not installed");
		}, 1_000);
		expect(await refresh(null, 0)).toBe(false);
	});
});
