import { describe, expect, it } from "bun:test";
import { hostChatsWith } from "./hostChatsWith";

const hostWithout =
	(...missing: string[]) =>
	async (presetId: string) => ({ supported: !missing.includes(presetId) });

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
