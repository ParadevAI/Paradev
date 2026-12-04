import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { TESTIMONIALS } from "@/app/[lang]/components/WallOfLoveSection/constants";
import { competitorCopy } from "./competitor-copy";

const PUBLIC_DIR = join(import.meta.dir, "../../../../../public");

describe.each(Object.entries(competitorCopy))("%s", (_slug, copy) => {
	test("uses testimonials that exist", () => {
		const ids = new Set(TESTIMONIALS.map((item) => item.id));
		for (const id of copy.testimonialIds) expect(ids.has(id)).toBe(true);
	});

	test("points every image at a file in public/", () => {
		const media = [copy.hero, ...copy.proofPoints.map((point) => point.media)];
		for (const item of media) {
			expect(existsSync(join(PUBLIC_DIR, item.src))).toBe(true);
		}
	});

	test("keeps the FAQ to 4 or 5 questions", () => {
		expect(copy.faq.length).toBeGreaterThanOrEqual(4);
		expect(copy.faq.length).toBeLessThanOrEqual(5);
	});
});
