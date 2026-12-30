import { describe, expect, test } from "bun:test";
import { cloudGlyphState } from "./cloudGlyphState";

describe("cloudGlyphState", () => {
	test("an asleep box reads waking while a wake is in flight", () => {
		expect(cloudGlyphState("asleep", false)).toBe("asleep");
		expect(cloudGlyphState("asleep", true)).toBe("waking");
	});

	test("awake and its old name ready read awake", () => {
		expect(cloudGlyphState("awake", false)).toBe("awake");
		expect(cloudGlyphState("ready", true)).toBe("awake");
	});

	test("provisioning, failed and archived rows get no glyph", () => {
		for (const status of ["provisioning", "failed", "archived"]) {
			expect(cloudGlyphState(status, false)).toBeNull();
		}
	});
});
