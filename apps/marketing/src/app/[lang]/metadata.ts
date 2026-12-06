import { SUPPORTED_LOCALES, type SupportedLocale } from "@superset/i18n";
import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Metadata } from "next";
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

/** The MDX bodies and production-run essay currently exist only in English. */
export function hasLocalizedContent(path: string): boolean {
	if (path === "/compare/superset-vs-conductor") return true;
	return !(
		/^\/(blog|changelog|compare)\/[^/]+$/.test(path) ||
		[
			"/agent-orchestration",
			"/dpa",
			"/land/black-friday",
			"/multiplayer-coding-agents",
			"/parallel-coding-agents",
			"/privacy",
			"/security",
			"/subprocessors",
			"/terms",
			"/the-production-run",
		].includes(path)
	);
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
	if (!hasLocalizedContent(path)) {
		return { canonical: localeUrl("en", path), ...types };
	}

	const languages: Record<string, string> = {
		"x-default": localeUrl("en", path),
	};
	for (const locale of SUPPORTED_LOCALES) {
		languages[locale] = localeUrl(locale, path);
	}
	return { canonical: localeUrl(lang, path), languages, ...types };
}
