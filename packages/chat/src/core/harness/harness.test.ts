import { describe, expect, test } from "bun:test";
import {
	acpHarnessForPreset,
	acpStartModes,
	HIDDEN_MODE_IDS,
	presetForAcpHarness,
	presetForAnyHarness,
} from "./harness";

describe("acpHarnessForPreset", () => {
	test("maps the agents that run as chats", () => {
		expect(acpHarnessForPreset("claude")).toBe("claude-acp");
		expect(acpHarnessForPreset("codex")).toBe("codex-acp");
		expect(acpHarnessForPreset("opencode")).toBe("opencode-acp");
		expect(acpHarnessForPreset("pi")).toBe("pi-acp");
		expect(acpHarnessForPreset("pdev")).toBe("pdev-acp");
		expect(acpHarnessForPreset("agy")).toBe("agy-acp");
		expect(acpHarnessForPreset("fx")).toBe("fx-acp");
	});

	test("anything else is not a chat", () => {
		expect(
			acpHarnessForPreset("3f1d9c2a-7b55-4e41-9a3e-6f0b2c8d1e77"),
		).toBeUndefined();
		expect(acpHarnessForPreset("amp")).toBeUndefined();
		expect(acpHarnessForPreset(null)).toBeUndefined();
		expect(acpHarnessForPreset(undefined)).toBeUndefined();
	});
});

describe("presetForAcpHarness", () => {
	test("reverses the ACP map only", () => {
		expect(presetForAcpHarness("claude-acp")).toBe("claude");
		expect(presetForAcpHarness("pdev-acp")).toBe("pdev");
		expect(presetForAcpHarness("fx-acp")).toBe("fx");
		expect(presetForAcpHarness("claude-code")).toBeUndefined();
	});
});

describe("presetForAnyHarness", () => {
	test("also names the agent behind a pre-ACP harness", () => {
		expect(presetForAnyHarness("claude-acp")).toBe("claude");
		expect(presetForAnyHarness("claude-code")).toBe("claude");
		expect(presetForAnyHarness("codex")).toBe("codex");
		expect(presetForAnyHarness("unknown")).toBeUndefined();
	});
});

describe("acpStartModes", () => {
	test("Antigravity offers edit approval between asking and auto, with Plan separate", () => {
		const start = acpStartModes("agy");
		expect(start?.defaultModeId).toBe("auto");
		expect(
			start?.modes
				.map((mode) => mode.id)
				.filter((id) => !HIDDEN_MODE_IDS.has(id)),
		).toEqual(["default", "accept-edits", "auto"]);
	});

	test("fx starts in full-access alongside ask and auto", () => {
		const start = acpStartModes("fx");
		expect(start?.defaultModeId).toBe("full-access");
		expect(start?.modes.map((mode) => mode.id)).toEqual([
			"ask",
			"auto",
			"full-access",
		]);
	});

	test("a start mode's default is one of its modes, and agents without known modes offer none", () => {
		for (const preset of ["claude", "codex", "pdev", "agy", "fx"]) {
			const start = acpStartModes(preset);
			expect(start?.modes.some((mode) => mode.id === start.defaultModeId)).toBe(
				true,
			);
		}
		expect(acpStartModes("opencode")).toBeUndefined();
		expect(acpStartModes("omp")).toBeUndefined();
	});
});
