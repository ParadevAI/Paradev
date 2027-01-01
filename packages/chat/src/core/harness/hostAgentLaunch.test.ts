import { expect, mock, test } from "bun:test";
import { hostAgentLaunch } from "./hostAgentLaunch";

const grok = {
	presetId: "grok",
	chat: true,
	model: "grok-5-beta",
	effort: "high",
	mode: "ask",
};

const updateRequired = "This host needs an update";

test("a Grok chat never falls back to an auto-approving terminal", async () => {
	await expect(
		hostAgentLaunch(
			{ presetId: "grok", chat: true },
			async () => ({ supported: false }),
			updateRequired,
		),
	).rejects.toThrow(updateRequired);
});

test.each([
	["chat", true],
	["terminal", false],
] as const)("a host without sessions.capabilities cannot drop a Grok %s pick", async (_, chat) => {
	await expect(
		hostAgentLaunch(
			{ ...grok, chat },
			async () => {
				throw new Error('No procedure found on path "sessions.capabilities"');
			},
			updateRequired,
		),
	).rejects.toThrow(updateRequired);
});

test("a plain Grok terminal still opens on an older host", async () => {
	const capabilities = mock(async () => ({ supported: false }));
	const launch = await hostAgentLaunch(
		{ presetId: "grok", chat: false },
		capabilities,
		updateRequired,
	);
	expect(launch).toEqual({
		chatHarness: undefined,
		model: undefined,
		effort: undefined,
		mode: undefined,
	});
	expect(capabilities).not.toHaveBeenCalled();
});

test("a Grok host keeps the selected model and effort on either surface", async () => {
	const capabilities = mock(async () => ({ supported: true }));
	for (const chat of [true, false]) {
		expect(
			await hostAgentLaunch({ ...grok, chat }, capabilities, updateRequired),
		).toEqual({
			chatHarness: chat ? "grok-acp" : undefined,
			model: grok.model,
			effort: grok.effort,
			mode: grok.mode,
		});
	}
	expect(capabilities).toHaveBeenCalledWith({ agent: "grok" });
});

test("a connection failure leaves the launch retryable with its original picks", async () => {
	const offline = new Error("offline");
	await expect(
		hostAgentLaunch(
			grok,
			async () => {
				throw offline;
			},
			updateRequired,
		),
	).rejects.toBe(offline);
});

test("Claude can still start a chat without a capability check", async () => {
	const capabilities = mock(async () => ({ supported: false }));
	const launch = await hostAgentLaunch(
		{ presetId: "claude", chat: true },
		capabilities,
		updateRequired,
	);
	expect(launch.chatHarness).toBe("claude-acp");
	expect(capabilities).not.toHaveBeenCalled();
});
