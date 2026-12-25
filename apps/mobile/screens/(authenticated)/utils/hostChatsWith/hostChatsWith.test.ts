import { describe, expect, it } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import {
	canFallbackToTerminal,
	hostChatsWith,
	rememberedStartMode,
	terminalFallbackUnavailableMessage,
} from "./hostChatsWith";

const hostWithout =
	(...missing: string[]) =>
	async (agent: string) => ({ supported: !missing.includes(agent) });

const missingCapabilitiesHost = () =>
	Promise.reject(
		new TRPCClientError('No procedure found on path "sessions.capabilities"'),
	);

describe("hostChatsWith", () => {
	it("returns false for a preset an older host cannot run as a chat", async () => {
		expect(await hostChatsWith("fx", hostWithout("fx"))).toBe(false);
		expect(await hostChatsWith("claude", hostWithout("fx"))).toBe(true);
	});

	it("treats hosts without sessions.capabilities as unsupported for newer harnesses only", async () => {
		expect(await hostChatsWith("fx", missingCapabilitiesHost)).toBe(false);
		expect(
			await hostChatsWith("cfg-uuid", missingCapabilitiesHost, {
				presetId: "fx",
			}),
		).toBe(false);
		expect(await hostChatsWith("agy", missingCapabilitiesHost)).toBe(false);
		expect(await hostChatsWith("claude", missingCapabilitiesHost)).toBe(true);
		expect(await hostChatsWith("codex", missingCapabilitiesHost)).toBe(true);
		expect(
			await hostChatsWith("claude", missingCapabilitiesHost, {
				hostVersion: "1.33.0",
			}),
		).toBe(false);
		expect(
			await hostChatsWith("claude", missingCapabilitiesHost, {
				hostVersion: "1.34.0",
			}),
		).toBe(true);
		expect(
			await hostChatsWith("pdev", missingCapabilitiesHost, {
				hostVersion: "1.38.0",
			}),
		).toBe(false);
		expect(
			await hostChatsWith("pdev", missingCapabilitiesHost, {
				hostVersion: "1.39.0",
			}),
		).toBe(true);
	});

	it("keeps the chat when the host does not answer", async () => {
		const offline = () => Promise.reject(new Error("fetch failed"));
		expect(await hostChatsWith("fx", offline)).toBe(true);
	});

	it("keeps the chat when the host times out", async () => {
		const hung = () => new Promise<{ supported: boolean }>(() => {});
		expect(await hostChatsWith("fx", hung, { timeoutMs: 10 })).toBe(true);
	});
});

describe("rememberedStartMode", () => {
	it("returns a saved mode supported by the preset", () => {
		expect(rememberedStartMode("fx", { fx: "ask" })).toBe("ask");
		expect(rememberedStartMode("fx", { fx: "full-access" })).toBe(
			"full-access",
		);
	});

	it("ignores missing or unknown saved modes", () => {
		expect(rememberedStartMode("fx", {})).toBeUndefined();
		expect(rememberedStartMode("fx", { fx: "plan" })).toBeUndefined();
		expect(rememberedStartMode(undefined, { fx: "ask" })).toBeUndefined();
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

describe("terminalFallbackUnavailableMessage", () => {
	it("uses the agent label and translated mode title", () => {
		const message = terminalFallbackUnavailableMessage({
			agentLabel: "fx",
			presetId: "fx",
			modeId: "ask",
			translate: (descriptor) => descriptor.message ?? "",
		});
		expect(message).toContain("fx");
		expect(message).toContain("Ask for approval");
	});
});
