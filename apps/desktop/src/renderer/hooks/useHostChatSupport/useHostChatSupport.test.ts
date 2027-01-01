import { describe, expect, it } from "bun:test";
import {
	canSwitchToChatAgent,
	firstHostChatPreset,
	hostChatsWith,
} from "./useHostChatSupport";

const hostWithout =
	(...missing: string[]) =>
	async (presetId: string) => ({ supported: !missing.includes(presetId) });

it("only offers a switch to Grok after the host confirms support", () => {
	const supported = { data: { supported: true } };
	expect(canSwitchToChatAgent("grok", undefined)).toBe(false);
	expect(canSwitchToChatAgent("grok", { data: { supported: false } })).toBe(
		false,
	);
	expect(
		canSwitchToChatAgent("grok", { ...supported, error: new Error("offline") }),
	).toBe(false);
	expect(canSwitchToChatAgent("grok", supported)).toBe(true);
	expect(canSwitchToChatAgent("claude", undefined)).toBe(true);
});

describe("hostChatsWith", () => {
	it("is false for a preset the host has no chat harness for", async () => {
		expect(await hostChatsWith("agy", hostWithout("agy"))).toBe(false);
		expect(await hostChatsWith("claude", hostWithout("agy"))).toBe(true);
	});

	it("keeps the chat when the host does not answer", async () => {
		const offline = () => Promise.reject(new Error("fetch failed"));
		expect(await hostChatsWith("agy", offline)).toBe(true);
		expect(await hostChatsWith("grok", offline)).toBe(true);
	});
});

describe("firstHostChatPreset", () => {
	it("skips remembered Grok on a host that predates chat capabilities", async () => {
		const legacyHost = async () => {
			throw new Error('No procedure found on path "sessions.capabilities"');
		};
		expect(await firstHostChatPreset(["grok", "claude"], legacyHost)).toBe(
			"claude",
		);
	});

	it("skips a remembered agent the host cannot chat with", async () => {
		expect(
			await firstHostChatPreset(["agy", "claude"], hostWithout("agy")),
		).toBe("claude");
	});

	it("is undefined when the host can chat with none of them", async () => {
		expect(
			await firstHostChatPreset(["agy"], hostWithout("agy")),
		).toBeUndefined();
	});
});
