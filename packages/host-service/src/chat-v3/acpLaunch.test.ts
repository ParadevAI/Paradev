import { describe, expect, it } from "bun:test";
import { ACP_HARNESSES } from "./acpCatalogue";
import { withEnvDefaults } from "./acpLaunch";

describe("withEnvDefaults", () => {
	const claudeDefaults = ACP_HARNESSES["claude-acp"]?.envDefaults;

	it("turns on Claude Code's Artifact tools in chat", () => {
		expect(withEnvDefaults({ PATH: "/bin" }, claudeDefaults)).toEqual({
			PATH: "/bin",
			CLAUDE_CODE_ARTIFACT: "1",
		});
	});

	it("keeps a value the user set", () => {
		expect(
			withEnvDefaults({ CLAUDE_CODE_ARTIFACT: "0" }, claudeDefaults)
				.CLAUDE_CODE_ARTIFACT,
		).toBe("0");
	});
});
