import { describe, expect, test } from "bun:test";
import {
	DEV_VOICES,
	devVoice,
	isDevVoiceId,
	voicePreviewText,
} from "./dev-voices.ts";

describe("dev voices", () => {
	test("a varied list of distinct ElevenLabs ids, each described by sound and style", () => {
		expect(DEV_VOICES.length).toBeGreaterThanOrEqual(8);
		expect(DEV_VOICES.length).toBeLessThanOrEqual(12);
		expect(new Set(DEV_VOICES.map((v) => v.id)).size).toBe(DEV_VOICES.length);
		for (const v of DEV_VOICES) {
			expect(v.id).toMatch(/^[A-Za-z0-9]{20}$/);
			expect(v.description).toContain(" · ");
		}
	});

	test("only listed ids and the ones they replace are voices; null is the default", () => {
		expect(isDevVoiceId("22N9cF8z0o7y23njdyaY")).toBe(true);
		expect(isDevVoiceId("nope")).toBe(false);
		expect(isDevVoiceId(null)).toBe(false);
		expect(devVoice("22N9cF8z0o7y23njdyaY")?.name).toBe("Florence");
		expect(devVoice(null)).toBeUndefined();
		expect(devVoice("gone")).toBeUndefined();
	});

	test("a stored voice that expired speaks in its replacement, and is never offered", () => {
		expect(isDevVoiceId("pFZP5JQG7iQjIQuC4Bku")).toBe(true);
		expect(devVoice("pFZP5JQG7iQjIQuC4Bku")?.name).toBe("Florence");
		const expired = DEV_VOICES.flatMap((v) => v.replaces ?? []);
		expect(new Set(expired).size).toBe(10);
		for (const v of DEV_VOICES) expect(expired).not.toContain(v.id);
	});

	test("a preview introduces the Dev by name", () => {
		expect(voicePreviewText("Juniper")).toBe(
			"Hi, I'm Juniper. This is how I sound.",
		);
		expect(voicePreviewText("  ")).toBe("Hi, I'm Dev. This is how I sound.");
	});
});
