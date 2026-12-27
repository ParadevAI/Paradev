import { expect, test } from "bun:test";
import { shellToRestart } from "./shellToRestart";

const woken = {
	afterWake: true,
	listed: true,
	candidate: "shell-1",
	rememberedTerminalId: "shell-1",
	rememberedKind: "terminal" as const,
	rows: [{ terminalId: "chat-1" }],
};

test("a remembered terminal the woken box no longer lists is started again, not swapped for the chat", () => {
	expect(shellToRestart(woken)).toBe("shell-1");
	expect(shellToRestart({ ...woken, rows: [{ terminalId: "shell-1" }] })).toBe(
		null,
	);
	expect(shellToRestart({ ...woken, afterWake: false })).toBe(null);
	expect(shellToRestart({ ...woken, listed: false })).toBe(null);
	expect(shellToRestart({ ...woken, rememberedKind: "chat" })).toBe(null);
	expect(shellToRestart({ ...woken, candidate: "picked-2" })).toBe(null);
});
