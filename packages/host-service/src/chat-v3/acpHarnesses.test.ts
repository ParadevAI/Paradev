import { describe, expect, it } from "bun:test";
import { acpStartModes, presetForAcpHarness } from "@superset/chat/core";
import { valid } from "semver";
import {
	ACP_HARNESSES,
	acpHarnessForPreset,
	UNGATED_VERSION,
} from "./acpCatalogue";

const entries = Object.entries(ACP_HARNESSES);

describe("ACP_HARNESSES", () => {
	it("serves every harness the product maps to", () => {
		const ids = entries.map(([id]) => id);
		expect(ids).toContain("claude-acp");
		expect(ids).toContain("codex-acp");
		expect(ids).toContain("pi-acp");
		expect(ids).toContain("pdev-acp");
		expect(ids).toContain("agy-acp");
		expect(ids).toContain("grok-acp");
	});

	it.each(
		entries,
	)("%s maps the same preset and start mode as the chat package", (id, entry) => {
		const preset = presetForAcpHarness(id);
		if (!preset) return;
		expect(acpHarnessForPreset(preset)).toBe(id);
		expect(acpStartModes(preset)?.defaultModeId).toBe(entry.startModeId);
	});

	it("launches the native Grok Build ACP server", () => {
		expect(acpHarnessForPreset("grok")).toBe("grok-acp");
		expect(ACP_HARNESSES["grok-acp"]).toMatchObject({
			binary: "grok",
			args: ["agent", "stdio"],
			startModeId: "default",
		});
		expect(ACP_HARNESSES["grok-acp"]?.adapter).toBeUndefined();
	});

	it("runs pdev as its own ACP server with no adapter", () => {
		expect(acpHarnessForPreset("pdev")).toBe("pdev-acp");
		expect(ACP_HARNESSES["pdev-acp"]).toMatchObject({
			binary: "pdev",
			args: ["acp"],
		});
		expect(ACP_HARNESSES["pdev-acp"]?.adapter).toBeUndefined();
	});

	it.each(entries)("%s names a binary and a usable floor", (_id, entry) => {
		expect(entry.binary).not.toBe("");
		expect(valid(entry.minVersion)).not.toBeNull();
	});

	it.each(entries)("%s tells a gated reader how to upgrade", (_id, entry) => {
		if (entry.minVersion === UNGATED_VERSION) return;
		expect(entry.upgrade).toBeTypeOf("string");
		expect(entry.upgrade).not.toBe("");
	});

	it.each(entries)("%s can reach the CLI it translates for", (_id, entry) => {
		if (entry.adapter === undefined) return;
		expect(entry.executableEnv).not.toBe("");
	});
});
