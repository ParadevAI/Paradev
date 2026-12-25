import { describe, expect, it } from "bun:test";
import { AGENT_DEFAULT_MODE } from "@superset/chat/protocol";
import { ACP_HARNESSES } from "./acpCatalogue";
import { launchArgs, withEnvDefaults } from "./acpLaunch";

describe("withEnvDefaults", () => {
	const claudeDefaults = ACP_HARNESSES["claude-acp"]?.envDefaults;

	it("turns on Claude Code's Artifact tools in chat", () => {
		expect(withEnvDefaults({ PATH: "/bin" }, claudeDefaults)).toMatchObject({
			PATH: "/bin",
			CLAUDE_CODE_ARTIFACT: "1",
		});
	});

	it("asks Claude for a summary of its thinking in chat", () => {
		expect(
			withEnvDefaults({ PATH: "/bin" }, claudeDefaults)
				.CLAUDE_CODE_THINKING_DISPLAY,
		).toBe("summarized");
	});

	it("keeps a value the user set", () => {
		expect(
			withEnvDefaults({ CLAUDE_CODE_ARTIFACT: "0" }, claudeDefaults)
				.CLAUDE_CODE_ARTIFACT,
		).toBe("0");
	});
});

describe("launchArgs", () => {
	const fx = ACP_HARNESSES["fx-acp"];
	const agy = ACP_HARNESSES["agy-acp"];
	if (!fx || !agy) throw new Error("expected fx-acp and agy-acp entries");

	it("passes the default mode flag on a new fx chat", () => {
		expect(launchArgs(fx, { harness: "fx-acp" })).toEqual([
			"acp",
			"--permission-mode",
			"full-access",
		]);
	});

	it("passes an explicit fx mode on new and resumed chats", () => {
		expect(launchArgs(fx, { harness: "fx-acp", modeId: "ask" })).toEqual([
			"acp",
			"--permission-mode",
			"ask",
		]);
		expect(
			launchArgs(fx, {
				harness: "fx-acp",
				modeId: "auto",
				resume: { harnessSessionId: "s1" },
			}),
		).toEqual(["acp", "--permission-mode", "auto"]);
	});

	it("omits the mode flag for agent default or resumed chats without a mode", () => {
		expect(
			launchArgs(fx, { harness: "fx-acp", modeId: AGENT_DEFAULT_MODE }),
		).toEqual(["acp"]);
		expect(
			launchArgs(fx, {
				harness: "fx-acp",
				resume: { harnessSessionId: "s1" },
			}),
		).toEqual(["acp"]);
	});

	it("rejects unknown mode ids instead of widening to full-access", () => {
		for (const modeId of ["read-only", "default", "plan", "unknown", ""]) {
			expect(() => launchArgs(fx, { harness: "fx-acp", modeId })).toThrow(
				/Unsupported mode/,
			);
		}
		expect(() =>
			launchArgs(fx, {
				harness: "fx-acp",
				modeId: "unknown",
				resume: { harnessSessionId: "s1" },
			}),
		).toThrow(/Unsupported mode/);
	});

	it("returns base args for harnesses without modeFlag", () => {
		expect(launchArgs(agy, { harness: "agy-acp", modeId: "auto" })).toEqual([
			"acp",
		]);
	});
});
