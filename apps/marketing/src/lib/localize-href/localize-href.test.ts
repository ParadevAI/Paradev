import { expect, test } from "bun:test";
import { localizeHref } from "./localize-href";

test("prefixes site pages with the locale and keeps English URLs bare", () => {
	expect(localizeHref("fr", "/")).toBe("/fr");
	expect(localizeHref("fr", "/#features")).toBe("/fr#features");
	expect(localizeHref("fr", "/compare/a#faq")).toBe("/fr/compare/a#faq");
	expect(localizeHref("en", "/pricing")).toBe("/pricing");
});

test("leaves localized, external and file links alone", () => {
	for (const href of [
		"/fr/media",
		"/llms.txt",
		"#faq",
		"//example.com/a",
		"https://docs.paradev.com/mcp-server",
		"mailto:a@example.com",
	]) {
		expect(localizeHref("fr", href)).toBe(href);
	}
});
