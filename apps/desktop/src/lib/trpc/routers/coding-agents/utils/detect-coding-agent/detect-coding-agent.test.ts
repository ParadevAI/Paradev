import { describe, expect, spyOn, test } from "bun:test";
import type { AgentBinary } from "@superset/agent-setup/agent-binary";
import { cliFloor } from "@superset/host-service/acp-catalogue";
import { detectCodingAgent } from "./detect-coding-agent";

const CLAUDE_FLOOR = cliFloor("claude-acp").minVersion;

function deps(
	binary: AgentBinary | null,
	versionOutput: string,
	whoamiOutput = "",
) {
	const calls: string[][] = [];
	return {
		calls,
		userPath: async () => "/opt/homebrew/bin:/usr/bin",
		resolve: () => binary,
		run: async (command: string, args: string[]) => {
			calls.push([command, ...args]);
			return {
				code: 0,
				stdout: args[0] === "whoami" ? whoamiOutput : versionOutput,
			};
		},
	};
}

describe("detectCodingAgent", () => {
	test.each([
		false,
		true,
	])("reads Grok's signed-in flag (%p) without returning account data", async (isAuthenticated) => {
		const found = { path: "/managed/grok", source: "paradev" } as const;
		const d = deps(
			found,
			`grok ${cliFloor("grok-acp").minVersion} (unified)`,
			JSON.stringify({ isAuthenticated, email: "test@example.com" }),
		);
		const status = await detectCodingAgent("grok", d);
		expect(d.calls).toEqual([
			[found.path, "--version"],
			[found.path, "whoami", "--format", "json"],
		]);
		expect(status.grokSignedIn).toBe(isAuthenticated);
		expect(status).not.toHaveProperty("email");
	});

	test("reports invalid Grok sign-in data without logging the account", async () => {
		const d = deps(
			{ path: "/managed/grok", source: "paradev" },
			`grok ${cliFloor("grok-acp").minVersion} (unified)`,
			"test@example.com",
		);
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			expect((await detectCodingAgent("grok", d)).grokSignedIn).toBeUndefined();
			expect(warn.mock.calls).toEqual([
				["[coding-agents] Could not check Grok sign-in", "invalid JSON"],
			]);
		} finally {
			warn.mockRestore();
		}
	});

	test("onboarding can check the Grok install without waiting for sign-in", async () => {
		const d = deps(
			{ path: "/usr/bin/grok", source: "path" },
			`grok ${cliFloor("grok-acp").minVersion}`,
		);
		const status = await detectCodingAgent("grok", d, { checkSignIn: false });
		expect(status.usable).toBe(true);
		expect(status.grokSignedIn).toBeUndefined();
		expect(d.calls).toEqual([["/usr/bin/grok", "--version"]]);
	});

	test("does not send whoami to an old Grok CLI", async () => {
		const d = deps({ path: "/usr/bin/grok", source: "path" }, "grok 1.0.0");
		expect((await detectCodingAgent("grok", d)).usable).toBe(false);
		expect(d.calls).toEqual([["/usr/bin/grok", "--version"]]);
	});

	test("is usable only at the version host-service needs for chat", async () => {
		const found = { path: "/opt/homebrew/bin/claude", source: "path" } as const;
		expect(
			await detectCodingAgent("claude", deps(found, "2.1.322 (Claude Code)\n")),
		).toMatchObject({ installed: true, version: "2.1.322", usable: true });
		expect(
			await detectCodingAgent("claude", deps(found, "1.0.0 (Claude Code)\n")),
		).toMatchObject({
			installed: true,
			usable: false,
			minVersion: CLAUDE_FLOOR,
		});
	});

	test("runs nothing when the agent is missing", async () => {
		const d = deps(null, "");
		expect(await detectCodingAgent("codex", d)).toMatchObject({
			installed: false,
			usable: false,
		});
		expect(d.calls).toEqual([]);
	});
});
