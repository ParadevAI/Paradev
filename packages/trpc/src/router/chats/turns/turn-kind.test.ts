import { expect, test } from "bun:test";
import { stepTurnKind } from "./turn-kind";

test("nobody waits on an automation's turn, as on a notice turn", () => {
	expect(stepTurnKind({ parentTurnId: null, startedBy: "automation" })).toBe(
		"automation",
	);
	expect(stepTurnKind({ parentTurnId: null, startedBy: "notice" })).toBe(
		"notice",
	);
	expect(
		stepTurnKind({ parentTurnId: null, startedBy: "message" }),
	).toBeUndefined();
	expect(
		stepTurnKind({ parentTurnId: crypto.randomUUID(), startedBy: "ask" }),
	).toBe("ask");
});
