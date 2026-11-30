import { expect, test } from "bun:test";
import { COMPANY } from "@superset/shared/constants";
import { contentMarkdown } from "./content-markdown";

test("renders the content components as Markdown", () => {
	const source = [
		'Ships now <PRBadge url="https://github.com/o/r/pull/42" />.',
		"",
		'<Video src="/changelog/demo.mp4" title="A demo" />',
		"",
		"<TestimonialGrid>",
		"",
		'<Testimonial name="Ada" role="CTO, Example" href="https://example.com" featured>',
		"",
		"It works.",
		"",
		"</Testimonial>",
		"",
		"</TestimonialGrid>",
		"",
		'<StoreBadges source="blog" />',
	].join("\n");
	expect(contentMarkdown(source)).toBe(
		[
			"Ships now ([#42](https://github.com/o/r/pull/42)).",
			"",
			`[Video: A demo](${COMPANY.MARKETING_URL}/changelog/demo.mp4)`,
			"",
			"> It works.",
			">",
			"> [Ada](https://example.com), CTO, Example",
		].join("\n"),
	);
});
