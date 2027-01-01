import { expect, test } from "bun:test";
import { withoutPlan } from "./withoutPlan";

test("leaves only the text typed after /plan", () => {
	expect(withoutPlan("/plan fix the bug\n\nin auth")).toBe(
		"fix the bug\n\nin auth",
	);
	expect(withoutPlan("/planning fix it")).toBe("/planning fix it");
	expect(withoutPlan("fix /plan handling")).toBe("fix /plan handling");
});
