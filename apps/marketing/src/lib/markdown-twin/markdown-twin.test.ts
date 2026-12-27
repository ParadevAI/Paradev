import { expect, test } from "bun:test";
import {
	acceptsMarkdown,
	markdownRewritePath,
	markdownTwinHref,
} from "./markdown-twin";

const MARKDOWN = "text/markdown, text/html;q=0.9, */*;q=0.1";
const BROWSER =
	"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";

test("treats a request as Markdown only when text/markdown is listed", () => {
	expect(acceptsMarkdown(MARKDOWN)).toBe(true);
	expect(acceptsMarkdown("text/html, Text/Markdown;q=0.5")).toBe(true);
	expect(acceptsMarkdown(BROWSER)).toBe(false);
	expect(acceptsMarkdown("*/*")).toBe(false);
	expect(acceptsMarkdown("text/*")).toBe(false);
	expect(acceptsMarkdown("text/markdown;q=0")).toBe(false);
	expect(acceptsMarkdown(null)).toBe(false);
});

test("maps a .md URL to the route that renders it", () => {
	expect(markdownRewritePath("/compare/a-vs-b.md", null)).toBe(
		"/en/md/compare/a-vs-b",
	);
	expect(markdownRewritePath("/nl/blog/a-post.md", BROWSER)).toBe(
		"/nl/md/blog/a-post",
	);
	expect(markdownRewritePath("/changelog/2026-01-01-x.md", null)).toBe(
		"/en/md/changelog/2026-01-01-x",
	);
	expect(markdownRewritePath("/parallel-coding-agents.md", null)).toBe(
		"/en/md/category/parallel-coding-agents",
	);
	expect(markdownRewritePath("/zh-CN/privacy.md", null)).toBe(
		"/zh-CN/md/legal/privacy",
	);
	expect(markdownRewritePath("/pricing.md", null)).toBe("/en/md/page/pricing");
	expect(markdownRewritePath("/fr/reviews.md", null)).toBe(
		"/fr/md/page/reviews",
	);
});

test("maps a page URL to its Markdown route when the client asks for Markdown", () => {
	expect(markdownRewritePath("/", MARKDOWN)).toBe("/index.md");
	expect(markdownRewritePath("/ja", MARKDOWN)).toBe("/index.md");
	expect(markdownRewritePath("/compare/a-vs-b", MARKDOWN)).toBe(
		"/en/md/compare/a-vs-b",
	);
	expect(markdownRewritePath("/fr/pricing/", MARKDOWN)).toBe(
		"/fr/md/page/pricing",
	);
	expect(markdownRewritePath("/compare/a-vs-b", BROWSER)).toBeUndefined();
	expect(markdownRewritePath("/compare/a-vs-b", "*/*")).toBeUndefined();
});

test("leaves pages without a Markdown source alone", () => {
	for (const path of [
		"/nothayden",
		"/it/marketplace/themes/ember",
		"/leaderboard",
		"/blog",
		"/blog/a-post/opengraph-image",
	]) {
		expect(markdownRewritePath(path, MARKDOWN)).toBeUndefined();
		expect(markdownRewritePath(`${path}.md`, MARKDOWN)).toBeUndefined();
		expect(markdownTwinHref(path)).toBeUndefined();
	}
	for (const path of ["/index.md", "/llms.md", "/agents.md", "/auth.md"]) {
		expect(markdownRewritePath(path, MARKDOWN)).toBeUndefined();
	}
});

test("names the .md URL of a page that has a twin", () => {
	expect(markdownTwinHref("/")).toBe("/index.md");
	expect(markdownTwinHref("/de")).toBe("/index.md");
	expect(markdownTwinHref("/compare/a-vs-b")).toBe("/compare/a-vs-b.md");
	expect(markdownTwinHref("/nl/compare/a-vs-b")).toBe("/nl/compare/a-vs-b.md");
	expect(markdownTwinHref("/pricing/")).toBe("/pricing.md");
});

test("reads the quality of a range whose quoted parameter holds a comma", () => {
	expect(acceptsMarkdown('text/markdown;profile="a,b";q=0, text/html')).toBe(
		false,
	);
	expect(acceptsMarkdown('text/html;x="text/markdown, y"')).toBe(false);
	expect(acceptsMarkdown('text/markdown;profile="a,b";q=0.5')).toBe(true);
});
