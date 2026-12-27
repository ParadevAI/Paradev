import { describe, expect, test } from "bun:test";
import { firstStartThisSession } from "./firstStartThisSession";

describe("firstStartThisSession", () => {
	test("reports a send after the launch onboarding, and each trigger once", () => {
		expect(firstStartThisSession("org-start", "launch")).toBe(true);
		expect(firstStartThisSession("org-start", "send")).toBe(true);
		expect(firstStartThisSession("org-start", "send")).toBe(false);
	});
});
