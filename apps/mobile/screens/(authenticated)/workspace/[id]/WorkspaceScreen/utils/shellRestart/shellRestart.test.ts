import { expect, test } from "bun:test";
import { shellToRestart } from "../shellToRestart";
import { idleShellRestart, shellRestart } from "./shellRestart";

const woken = {
	afterWake: true,
	listed: true,
	candidate: "shell-1",
	rememberedTerminalId: "shell-1",
	rememberedKind: "terminal" as const,
	rows: [{ terminalId: "chat-1" }],
};
const started = shellRestart(idleShellRestart, {
	type: "start",
	id: "shell-1",
});

test("a failed restart is given up at once, so the screen falls back without waiting out the wake", () => {
	const failed = shellRestart(started, { type: "failed", id: "shell-1" });
	expect(failed).toEqual({ restarting: null, abandoned: "shell-1" });
	expect(shellToRestart({ ...woken, abandoned: failed.abandoned })).toBe(null);
});

test("a restart the host never lists within the bound is released; one it lists is kept", () => {
	const lapsed = shellRestart(started, { type: "lapsed", id: "shell-1" });
	expect(lapsed).toEqual({ restarting: null, abandoned: "shell-1" });
	expect(shellToRestart({ ...woken, abandoned: lapsed.abandoned })).toBe(null);
	const listed = shellRestart(started, { type: "listed", id: "shell-1" });
	expect(shellRestart(listed, { type: "lapsed", id: "shell-1" })).toEqual(
		idleShellRestart,
	);
});

test("a new wake clears the given-up shell, so a second sleep and wake tries the restart again", () => {
	const gaveUp = shellRestart(started, { type: "failed", id: "shell-1" });
	const rewoken = shellRestart(gaveUp, { type: "wake" });
	expect(rewoken).toEqual(idleShellRestart);
	expect(shellToRestart({ ...woken, abandoned: rewoken.abandoned })).toBe(
		"shell-1",
	);
});
