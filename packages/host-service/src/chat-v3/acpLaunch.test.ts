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
	if (!fx) throw new Error("expected fx-acp entry");

	it("passes --permission-mode and rejects unknown modes", () => {
		const flag = (mode: string) => ["acp", "--permission-mode", mode];
		const resume = { harnessSessionId: "s1" };
		expect(launchArgs(fx, { harness: "fx-acp" })).toEqual(flag("full-access"));
		expect(launchArgs(fx, { harness: "fx-acp", modeId: "ask" })).toEqual(
			flag("ask"),
		);
		expect(
			launchArgs(fx, { harness: "fx-acp", modeId: "auto", resume }),
		).toEqual(flag("auto"));
		expect(
			launchArgs(fx, { harness: "fx-acp", modeId: AGENT_DEFAULT_MODE }),
		).toEqual(["acp"]);
		expect(launchArgs(fx, { harness: "fx-acp", resume })).toEqual(["acp"]);
		expect(() =>
			launchArgs(fx, { harness: "fx-acp", modeId: "read-only" }),
		).toThrow(/Unsupported mode/);
	});
});
