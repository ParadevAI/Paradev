import { describe, expect, test } from "bun:test";
import { SUPPORTED_LOCALES } from "@superset/i18n";
import { COMPANY } from "@superset/shared/constants";
import {
	hasLocalizedContent,
	localizedAlternates,
	pageOpenGraph,
} from "./metadata";

describe("indexable locale variants", () => {
	test.each([
		"/blog/parallel-coding-agents-guide",
		"/changelog/2026-03-09-codemirror-workspace",
		"/compare/superset-vs-warp",
		"/parallel-coding-agents",
		"/agent-orchestration",
		"/dpa",
		"/privacy",
		"/security",
		"/subprocessors",
		"/terms",
		"/the-production-run",
	])("consolidates untranslated content at %s", (path) => {
		for (const locale of SUPPORTED_LOCALES) {
			const alternates = localizedAlternates(locale, path);
			expect(alternates.canonical).toBe(`${COMPANY.MARKETING_URL}${path}`);
			expect(alternates.languages).toBeUndefined();
		}
		expect(hasLocalizedContent(path)).toBe(false);
	});

	test.each([
		"/",
		"/pricing",
		"/factory-2026",
		"/blog",
		"/compare",
		"/team",
	])("preserves translated pages at %s", (path) => {
		const alternates = localizedAlternates("fr", path);
		expect(alternates.canonical).toBe(
			`${COMPANY.MARKETING_URL}/fr${path === "/" ? "" : path}`,
		);
		expect(Object.keys(alternates.languages ?? {})).toHaveLength(
			SUPPORTED_LOCALES.length + 1,
		);
		expect(hasLocalizedContent(path)).toBe(true);
	});

	test("names the Markdown twin only for a page that has one", () => {
		expect(
			localizedAlternates("en", "/compare/superset-vs-warp").types,
		).toEqual({
			"text/markdown": `${COMPANY.MARKETING_URL}/compare/superset-vs-warp.md`,
		});
		expect(localizedAlternates("nl", "/pricing").types).toEqual({
			"text/markdown": `${COMPANY.MARKETING_URL}/nl/pricing.md`,
		});
		expect(localizedAlternates("nl", "/").types).toEqual({
			"text/markdown": `${COMPANY.MARKETING_URL}/index.md`,
		});
		expect(localizedAlternates("en", "/leaderboard").types).toBeUndefined();
	});
});

test("a page's Open Graph data always has a type and an image", () => {
	expect(pageOpenGraph({ title: "Blog", url: "/blog" })).toMatchObject({
		type: "website",
		images: ["/og-image.png"],
	});
	expect(
		pageOpenGraph({ type: "article", images: ["/hero.png"] }),
	).toMatchObject({ type: "article", images: ["/hero.png"] });
});
