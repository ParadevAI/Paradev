import { describe, expect, it } from "bun:test";
import { canFallbackToTerminal, hostChatsWith } from "./hostChatsWith";

const hostWithout =
	(...missing: string[]) =>
	async (agent: string) => ({ supported: !missing.includes(agent) });

describe("hostChatsWith", () => {
	it("returns false for a preset an older host cannot run as a chat", async () => {
		expect(await hostChatsWith("fx", hostWithout("fx"))).toBe(false);
		expect(await hostChatsWith("claude", hostWithout("fx"))).toBe(true);
	});

	it("keeps the chat when the host does not answer", async () => {
		const offline = () => Promise.reject(new Error("fetch failed"));
		expect(await hostChatsWith("fx", offline)).toBe(true);
	});

	it("keeps the chat when the host times out", async () => {
		const hung = () => new Promise<{ supported: boolean }>(() => {});
		expect(await hostChatsWith("fx", hung, 10)).toBe(true);
	});
});

describe("canFallbackToTerminal", () => {
	it("allows unset or full-access modes to fall back to a terminal", () => {
		expect(canFallbackToTerminal("fx", null)).toBe(true);
		expect(canFallbackToTerminal("fx", undefined)).toBe(true);
		expect(canFallbackToTerminal("fx", "full-access")).toBe(true);
		expect(canFallbackToTerminal("claude", "bypassPermissions")).toBe(true);
	});

	it("rejects narrower modes that have no terminal equivalent", () => {
		expect(canFallbackToTerminal("fx", "ask")).toBe(false);
		expect(canFallbackToTerminal("fx", "auto")).toBe(false);
		expect(canFallbackToTerminal("claude", "default")).toBe(false);
	});
});
