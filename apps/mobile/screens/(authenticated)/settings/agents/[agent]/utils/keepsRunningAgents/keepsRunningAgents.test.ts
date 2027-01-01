import { expect, test } from "bun:test";
import { keepsRunningAgents } from "./keepsRunningAgents";

const apiKey = {
	kind: "api_key" as const,
	provider: null,
	baseUrl: null,
	accountLabel: null,
};
const chatgpt = {
	...apiKey,
	kind: "subscription" as const,
	provider: "chatgpt",
	accountLabel: "work@example.com",
};

test("running agents take a new value of the same kind, and nothing else", () => {
	expect(keepsRunningAgents(apiKey, { ...apiKey })).toBe(true);
	expect(keepsRunningAgents(apiKey, chatgpt)).toBe(false);
	expect(keepsRunningAgents(apiKey, { ...apiKey, provider: "gateway" })).toBe(
		false,
	);
	expect(
		keepsRunningAgents(chatgpt, {
			...chatgpt,
			accountLabel: "home@example.com",
		}),
	).toBe(false);
});
