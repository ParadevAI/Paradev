import { SUPPORTED_LOCALES, type SupportedLocale } from "@superset/i18n";
import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Metadata } from "next";
import { availableArticleLocales } from "@/lib/localized-mdx";
import { markdownTwinHref } from "@/lib/markdown-twin";

type OpenGraph = NonNullable<Metadata["openGraph"]>;

/**
 * A page's `openGraph` replaces the layout's instead of merging with it, so
 * each page states the type, site name and image again through this.
 */
export function pageOpenGraph(openGraph: OpenGraph): OpenGraph {
	return {
		type: "website",
		siteName: BRAND.NAME,
		images: ["/og-image.png"],
		...openGraph,
	};
}

// English lives at the bare URL (Decision 1 of the localized-URLs plan:
// every inbound link keeps working); other locales take a path prefix.
export function localeUrl(lang: SupportedLocale, path: string): string {
	const suffix = path === "/" ? "" : path;
	return lang === "en"
		? `${COMPANY.MARKETING_URL}${suffix || "/"}`
		: `${COMPANY.MARKETING_URL}/${lang}${suffix}`;
}

const ENGLISH_ONLY: readonly SupportedLocale[] = ["en"];

/**
 * Locales a path is served in. A compare page has a locale only when its
 * translated MDX file exists; the other MDX bodies, the theme listings, the
 * team bios and the production-run essay exist only in English. The blog,
 * changelog, compare and theme indexes list those English entries, so they
 * are English-only too.
 */
export function contentLocales(path: string): readonly SupportedLocale[] {
	if (/^\/compare\/[^/]+$/.test(path))
		return availableArticleLocales(path) ?? ENGLISH_ONLY;
	return /^\/(blog|changelog|marketplace\/themes|team)\/[^/]+$/.test(path) ||
		[
			"/agent-orchestration",
			"/blog",
			"/changelog",
			"/compare",
			"/dpa",
			"/land/black-friday",
			"/marketplace/themes",
			"/multiplayer-coding-agents",
			"/parallel-coding-agents",
			"/privacy",
			"/security",
			"/subprocessors",
			"/terms",
			"/the-production-run",
		].includes(path)
		? ENGLISH_ONLY
		: SUPPORTED_LOCALES;
}

/** With a locale: the path is served in that locale. Without: in more than English. */
export function hasLocalizedContent(
	path: string,
	locale?: SupportedLocale,
): boolean {
	const locales = contentLocales(path);
	return locale ? locales.includes(locale) : locales.length > 1;
}

/** The English URL unless the path is served in this locale. */
export function canonicalUrl(lang: SupportedLocale, path: string): string {
	return localeUrl(hasLocalizedContent(path, lang) ? lang : "en", path);
}

/**
 * Translated pages name their locale siblings. An English-only article keeps
 * its English canonical even when rendered inside translated navigation.
 */
export function localizedAlternates(
	lang: SupportedLocale,
	path: string,
): NonNullable<Metadata["alternates"]> {
	const twin = markdownTwinHref(lang === "en" ? path : `/${lang}${path}`);
	const types = twin && {
		types: { "text/markdown": `${COMPANY.MARKETING_URL}${twin}` },
	};
	const locales = contentLocales(path);
	if (locales.length === 1 || !locales.includes(lang)) {
		return { canonical: canonicalUrl(lang, path), ...types };
	}

	const languages: Record<string, string> = {
		"x-default": localeUrl("en", path),
	};
	for (const locale of locales) {
		languages[locale] = localeUrl(locale, path);
	}
	return { canonical: canonicalUrl(lang, path), languages, ...types };
}
