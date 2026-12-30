import { expect, test } from "bun:test";
import { SUPPORTED_LOCALES } from "@superset/i18n";
import { getComparisonPage, getComparisonPages } from "./compare";
import { hasArticleTranslation } from "./localized-mdx";

test("every translated comparison page loads against its English source", () => {
	const slugs = getComparisonPages().map((page) => page.slug);
	const translated = SUPPORTED_LOCALES.filter(
		(locale) => locale !== "en",
	).flatMap((locale) =>
		slugs
			.filter((slug) => hasArticleTranslation("compare", slug, locale))
			.map((slug) => ({ slug, locale })),
	);
	const broken = translated
		.filter(({ slug, locale }) => !getComparisonPage(slug, locale))
		.map(({ slug, locale }) => `${locale}/${slug}`);

	expect(translated.length).toBeGreaterThan(0);
	expect(broken).toEqual([]);
});
