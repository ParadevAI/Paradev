import { describe, expect, it } from "bun:test";
import { ACP_HARNESSES } from "./acpCatalogue";
import { withEnvDefaults } from "./acpLaunch";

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
