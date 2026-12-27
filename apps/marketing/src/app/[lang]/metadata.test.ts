import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { SUPPORTED_LOCALES } from "@superset/i18n";
import { COMPANY } from "@superset/shared/constants";
import {
	canonicalUrl,
	contentLocales,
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
		"/marketplace/themes/brutalist",
		"/blog",
		"/changelog",
		"/compare",
		"/marketplace/themes",
		"/team/kiet",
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
		"/download",
		"/stats",
		"/browser",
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

	test("gives the Open Graph URL the same canonical as the page", () => {
		expect(canonicalUrl("fr", "/blog")).toBe(`${COMPANY.MARKETING_URL}/blog`);
		expect(canonicalUrl("de", "/team/kiet")).toBe(
			`${COMPANY.MARKETING_URL}/team/kiet`,
		);
		expect(canonicalUrl("fr", "/pricing")).toBe(
			`${COMPANY.MARKETING_URL}/fr/pricing`,
		);
		expect(canonicalUrl("en", "/")).toBe(`${COMPANY.MARKETING_URL}/`);
		for (const path of ["/blog", "/stats", "/team/kiet"]) {
			expect(canonicalUrl("vi", path)).toBe(
				localizedAlternates("vi", path).canonical as string,
			);
		}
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

describe("compare pages are served in the locales that have a translation file", () => {
	const content = path.join(process.cwd(), "content");
	const slugs = fs
		.readdirSync(path.join(content, "compare"))
		.map((file) => file.replace(/\.mdx$/, ""));
	const translatedIn = (slug: string) =>
		SUPPORTED_LOCALES.filter(
			(locale) =>
				locale === "en" ||
				fs.existsSync(
					path.join(content, "localized", locale, "compare", `${slug}.mdx`),
				),
		);

	test("every compare slug lists exactly its translation files", () => {
		for (const slug of slugs) {
			expect(contentLocales(`/compare/${slug}`)).toEqual(translatedIn(slug));
		}
		expect(contentLocales("/compare/superset-vs-conductor")).toEqual(
			SUPPORTED_LOCALES,
		);
		expect(contentLocales("/compare/superset-vs-warp")).toEqual(["en"]);
	});

	test("alternates name only translated locales, and others keep the English canonical", () => {
		for (const slug of slugs) {
			const page = `/compare/${slug}`;
			const locales = translatedIn(slug);
			for (const lang of SUPPORTED_LOCALES) {
				const alternates = localizedAlternates(lang, page);
				expect(hasLocalizedContent(page, lang)).toBe(locales.includes(lang));
				if (locales.length === 1 || !locales.includes(lang)) {
					expect(alternates.canonical).toBe(`${COMPANY.MARKETING_URL}${page}`);
					expect(alternates.languages).toBeUndefined();
					continue;
				}
				expect(alternates.canonical).toBe(
					`${COMPANY.MARKETING_URL}${lang === "en" ? "" : `/${lang}`}${page}`,
				);
				expect(Object.keys(alternates.languages ?? {}).sort()).toEqual(
					["x-default", ...locales].sort(),
				);
			}
		}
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
