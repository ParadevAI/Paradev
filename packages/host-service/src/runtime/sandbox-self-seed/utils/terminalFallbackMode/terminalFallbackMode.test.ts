import { describe, expect, it } from "bun:test";
import { terminalFallbackMode } from "./terminalFallbackMode";

describe("terminalFallbackMode", () => {
	it("drops an unset mode and the full-access default", () => {
		expect(terminalFallbackMode("codex", undefined)).toBeUndefined();
		expect(terminalFallbackMode("codex", "agent-full-access")).toBeUndefined();
		expect(terminalFallbackMode("claude", "bypassPermissions")).toBeUndefined();
		expect(terminalFallbackMode("fx", "full-access")).toBeUndefined();
	});

	it("refuses a narrower mode instead of widening it", () => {
		expect(() => terminalFallbackMode("codex", "read-only")).toThrow(
			'codex chat mode "read-only" has no terminal equivalent',
		);
		expect(() => terminalFallbackMode("claude", "plan")).toThrow();
		expect(() => terminalFallbackMode("fx", "ask")).toThrow();
	});

	it("refuses a default mode that is not full access", () => {
		expect(() => terminalFallbackMode("agy", "auto")).toThrow();
	});
});
