import { expect, test } from "bun:test";
import { replayTargetingProperties } from "./posthog-person";

test("a person who has not onboarded gets no onboarded property", () => {
	expect(
		replayTargetingProperties({ onboarded: false, planTier: "free" }),
	).toEqual({ plan_tier: "free" });
	expect(
		replayTargetingProperties({ onboarded: true, planTier: null }),
	).toEqual({ onboarded: true });
});
