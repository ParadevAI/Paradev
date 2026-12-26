import { expect, test } from "bun:test";
import { idleShellRestart, shellRestart } from "../shellRestart";
import { wakeStarts } from "./wakeStarts";

test("a restart refused during one wake stays given up until the next wake starts", () => {
	expect(wakeStarts({ wakingFromIdle: true, wakeSettling: false })).toBe(true);
	const refused = shellRestart(
		shellRestart(idleShellRestart, { type: "start", id: "shell-1" }),
		{ type: "failed", id: "shell-1" },
	);
	expect(wakeStarts({ wakingFromIdle: true, wakeSettling: true })).toBe(false);
	expect(refused.abandoned).toBe("shell-1");
});
