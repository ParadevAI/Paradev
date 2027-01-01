import { expect, mock, test } from "bun:test";
import { hostAgentLaunch } from "./hostAgentLaunch";

const grok = {
	presetId: "grok",
	chat: true,
	model: "grok-5-beta",
	effort: "high",
	mode: "ask",
};

test("an older host gets a plain Grok terminal instead of a chat", async () => {
	for (const chat of [true, false]) {
		expect(
			await hostAgentLaunch({ ...grok, chat }, async () => ({
				supported: false,
			})),
		).toEqual({
			chatHarness: undefined,
			model: undefined,
			effort: undefined,
			mode: undefined,
		});
	}
});

test("a host predating sessions.capabilities can still run Grok in a terminal", async () => {
	const launch = await hostAgentLaunch(grok, async () => {
		throw new Error('No procedure found on path "sessions.capabilities"');
	});
	expect(launch.chatHarness).toBeUndefined();
	expect(launch.model).toBeUndefined();
	expect(launch.effort).toBeUndefined();
});

test("a Grok host keeps the selected model and effort on either surface", async () => {
	const capabilities = mock(async () => ({ supported: true }));
	for (const chat of [true, false]) {
		expect(await hostAgentLaunch({ ...grok, chat }, capabilities)).toEqual({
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
		hostAgentLaunch(grok, async () => {
			throw offline;
		}),
	).rejects.toBe(offline);
});

test("Claude can still start a chat without a capability check", async () => {
	const capabilities = mock(async () => ({ supported: false }));
	const launch = await hostAgentLaunch(
		{ presetId: "claude", chat: true },
		capabilities,
	);
	expect(launch.chatHarness).toBe("claude-acp");
	expect(capabilities).not.toHaveBeenCalled();
});
