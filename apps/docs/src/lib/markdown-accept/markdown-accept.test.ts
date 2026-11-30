import { expect, test } from "bun:test";
import { ACCEPTS_MARKDOWN_PATTERN } from "./markdown-accept.mjs";

// Next.js anchors a `has` value the same way.
const accepts = (accept: string) =>
	new RegExp(`^${ACCEPTS_MARKDOWN_PATTERN}$`).test(accept);

test("matches an Accept header that lists text/markdown with a non-zero quality", () => {
	expect(accepts("text/markdown")).toBe(true);
	expect(accepts("text/markdown, text/html, */*")).toBe(true);
	expect(accepts("text/html, Text/Markdown;q=0.5")).toBe(true);
	expect(accepts("text/html;q=0, text/markdown; charset=utf-8")).toBe(true);
	expect(accepts('text/markdown;profile="a,b";q=0.2')).toBe(true);
});

test("does not match when text/markdown is absent or has zero quality", () => {
	expect(accepts("text/html, text/markdown;q=0")).toBe(false);
	expect(accepts("text/markdown; q=0.000, text/html")).toBe(false);
	expect(accepts('text/markdown;profile="a,b";q=0, text/html')).toBe(false);
	expect(accepts("text/markdown-preview")).toBe(false);
	expect(accepts("x-text/markdown")).toBe(false);
	expect(accepts("text/html,application/xhtml+xml,*/*;q=0.8")).toBe(false);
	expect(accepts("*/*")).toBe(false);
});
