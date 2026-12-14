import { expect, test } from "bun:test";
import { themeListings } from "@/lib/marketplace";
import { themeMetaDescription } from "./themeMetaDescription";

test("each theme gets its own search description that names Paradev once", () => {
	const descriptions = themeListings.map(themeMetaDescription);
	for (const description of descriptions) {
		expect(description.length).toBeGreaterThanOrEqual(130);
		expect(description.length).toBeLessThanOrEqual(160);
		expect(description.match(/\bParadev\b/g)).toHaveLength(1);
	}
	expect(new Set(descriptions).size).toBe(descriptions.length);
});
