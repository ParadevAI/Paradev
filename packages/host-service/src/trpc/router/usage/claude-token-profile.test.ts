import { describe, expect, test } from "bun:test";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLAUDE_OAUTH_TOKEN_FILE } from "@superset/agent-setup";
import {
	isClaudeSetupToken,
	readClaudeTokenProfile,
	writeClaudeTokenProfile,
} from "./claude-token-profile";

describe("claude token profiles", () => {
	test("writes the token private and reads back only the label", async () => {
		const dir = join(
			mkdtempSync(join(tmpdir(), "token-profile-")),
			".claude-work",
		);
		await writeClaudeTokenProfile(dir, "sk-ant-oat01-abc", "Work Max");
		expect(statSync(join(dir, CLAUDE_OAUTH_TOKEN_FILE)).mode & 0o777).toBe(
			0o600,
		);
		expect(await readClaudeTokenProfile(dir)).toEqual({ label: "Work Max" });
	});

	test("a dir without a token is not a token profile", async () => {
		expect(
			await readClaudeTokenProfile(
				mkdtempSync(join(tmpdir(), "token-profile-")),
			),
		).toBeNull();
	});

	test("accepts only setup tokens", () => {
		expect(isClaudeSetupToken("sk-ant-oat01-abc")).toBe(true);
		expect(isClaudeSetupToken("sk-ant-api03-abc")).toBe(false);
		expect(isClaudeSetupToken("sk-ant-oat01-a b")).toBe(false);
	});
});
