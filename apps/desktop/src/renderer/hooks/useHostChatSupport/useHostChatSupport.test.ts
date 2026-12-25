import { describe, expect, it } from "bun:test";
import {
	filterHostChatPresets,
	firstHostChatPreset,
	hostChatsWith,
} from "./useHostChatSupport";

const hostWithout =
	(...missing: string[]) =>
	async (presetId: string) => ({ supported: !missing.includes(presetId) });

const missingCapabilities = () =>
	Promise.reject(
		new Error('No procedure found on path "sessions.capabilities"'),
	);

describe("hostChatsWith", () => {
	it("is false for a preset the host has no chat harness for", async () => {
		expect(await hostChatsWith("agy", hostWithout("agy"))).toBe(false);
		expect(await hostChatsWith("claude", hostWithout("agy"))).toBe(true);
	});

	it("keeps the chat when the host does not answer", async () => {
		const offline = () => Promise.reject(new Error("fetch failed"));
		expect(await hostChatsWith("agy", offline)).toBe(true);
	});

	it("drops newer harnesses when the host lacks sessions.capabilities", async () => {
		expect(await hostChatsWith("fx", missingCapabilities, "1.39.0")).toBe(
			false,
		);
		expect(await hostChatsWith("agy", missingCapabilities, "1.39.0")).toBe(
			false,
		);
		expect(await hostChatsWith("claude", missingCapabilities, "1.39.0")).toBe(
			true,
		);
		expect(await hostChatsWith("claude", missingCapabilities, "1.33.0")).toBe(
			false,
		);
		expect(await hostChatsWith("claude", missingCapabilities, null)).toBe(true);
	});
});

describe("firstHostChatPreset", () => {
	it("skips a remembered agent the host cannot chat with", async () => {
		expect(
			await firstHostChatPreset(["agy", "claude"], hostWithout("agy")),
		).toBe("claude");
	});

	it("skips fx on a host lacking sessions.capabilities", async () => {
		expect(
			await firstHostChatPreset(
				["fx", "claude"],
				missingCapabilities,
				"1.39.0",
			),
		).toBe("claude");
	});

	it("is undefined when the host can chat with none of them", async () => {
		expect(
			await firstHostChatPreset(["agy"], hostWithout("agy")),
		).toBeUndefined();
	});
});

describe("filterHostChatPresets", () => {
	it("drops presets when sessions.capabilities fails with a missing procedure error", () => {
		const missingError = new Error(
			'No procedure found on path "sessions.capabilities"',
		);
		expect(
			filterHostChatPresets(
				["fx", "agy", "claude", "pdev"],
				[
					{ error: missingError },
					{ error: missingError },
					{ error: missingError },
					{ error: missingError },
				],
				"1.38.0",
			),
		).toEqual(["claude"]);
	});

	it("keeps presets on generic network errors", () => {
		const offline = new Error("fetch failed");
		expect(
			filterHostChatPresets(
				["fx", "claude"],
				[{ error: offline }, { error: offline }],
				"1.38.0",
			),
		).toEqual(["fx", "claude"]);
	});
});
