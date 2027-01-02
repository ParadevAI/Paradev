import { describe, expect, test } from "bun:test";
import { agentSignInCommand, grokLoginExitCode } from "./agentSignInCommand";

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

describe("grokLoginExitCode", () => {
	test("requires a confirmed login after the command succeeds", async () => {
		for (const [data, expected] of [
			[{ grokSignedIn: true }, 0],
			[{ grokSignedIn: false }, 1],
			[{}, 1],
			[undefined, 1],
		] as const) {
			expect(
				await grokLoginExitCode(async () => ({ isSuccess: true, data })),
			).toBe(expected);
		}
	});

	test("rejects cached sign-in data after a failed status check", async () => {
		expect(
			await grokLoginExitCode(async () => ({
				isSuccess: false,
				data: { grokSignedIn: true },
			})),
		).toBe(1);
	});

	test("returns a retryable failure when the status check rejects", async () => {
		expect(
			await grokLoginExitCode(async () => {
				throw new Error("status unavailable");
			}),
		).toBe(1);
	});
});
