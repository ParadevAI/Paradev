import { expect, test } from "bun:test";
import { REVIEW_SECTIONS, REVIEWS } from "./constants";

test("every review appears in exactly one section", () => {
	const placed = REVIEW_SECTIONS.flatMap((section) => section.reviewIds);
	expect([...placed].sort()).toEqual(REVIEWS.map((review) => review.id).sort());
});
