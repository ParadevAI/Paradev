import { expect, test } from "bun:test";
import { fitMetaDescription } from "./meta-description";

test("fitMetaDescription skips a sentence that overflows and keeps later ones", () => {
	expect(
		fitMetaDescription(["Lead.", "x".repeat(20), false, "Tail."], 20),
	).toBe("Lead. Tail.");
});

test("fitMetaDescription takes the first alternative that fits", () => {
	expect(
		fitMetaDescription(["Lead.", ["Too long to fit.", "Fits.", "Also."]], 12),
	).toBe("Lead. Fits.");
});
