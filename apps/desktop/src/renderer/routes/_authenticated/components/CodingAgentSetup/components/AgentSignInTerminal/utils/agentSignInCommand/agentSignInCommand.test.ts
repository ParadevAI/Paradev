import { describe, expect, test } from "bun:test";
import { agentSignInCommand } from "./agentSignInCommand";

describe("agentSignInCommand", () => {
	test("runs the detected binary by its absolute path", () => {
		expect(
			agentSignInCommand("codex", "/Users/a b/.paradev/agents/bin/codex"),
		).toBe("'/Users/a b/.paradev/agents/bin/codex' login");
		expect(
			agentSignInCommand("grok", "/Users/a b/.paradev/agents/bin/grok"),
		).toBe("'/Users/a b/.paradev/agents/bin/grok' login");
		expect(agentSignInCommand("claude", "/Users/a/.local/bin/claude")).toBe(
			"/Users/a/.local/bin/claude auth login",
		);
	});

	test("falls back to the bare name when detection found nothing", () => {
		expect(agentSignInCommand("claude", null)).toBe("claude auth login");
		expect(agentSignInCommand("grok", null)).toBe("grok login");
	});
});
