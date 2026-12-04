import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	buildClaudeTokenLoader,
	CLAUDE_OAUTH_TOKEN_FILE,
} from "./agent-wrappers-common";

function loadToken(env: Record<string, string>): string {
	return execFileSync(
		"bash",
		[
			"-c",
			`${buildClaudeTokenLoader()}printf "%s" "\${CLAUDE_CODE_OAUTH_TOKEN:-<unset>}"`,
		],
		{ env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf-8" },
	);
}

function tokenProfile(): string {
	const dir = mkdtempSync(join(tmpdir(), "superset-token-"));
	writeFileSync(join(dir, CLAUDE_OAUTH_TOKEN_FILE), "sk-ant-oat01-test");
	return dir;
}

describe("buildClaudeTokenLoader", () => {
	it("exports the profile's token", () => {
		expect(loadToken({ CLAUDE_CONFIG_DIR: tokenProfile() })).toBe(
			"sk-ant-oat01-test",
		);
	});

	it("keeps a token the user exported", () => {
		expect(
			loadToken({
				CLAUDE_CONFIG_DIR: tokenProfile(),
				CLAUDE_CODE_OAUTH_TOKEN: "mine",
			}),
		).toBe("mine");
	});

	it("does nothing for a login profile", () => {
		const dir = mkdtempSync(join(tmpdir(), "superset-token-"));
		expect(loadToken({ CLAUDE_CONFIG_DIR: dir })).toBe("<unset>");
	});
});
