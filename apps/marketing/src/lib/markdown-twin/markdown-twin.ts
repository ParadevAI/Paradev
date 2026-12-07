import { isSupportedLocale, type SupportedLocale } from "@superset/i18n";
import { SUPPORTED_LOCALES } from "@superset/i18n/locales";

export type MdxFamily = "compare" | "category" | "blog" | "changelog" | "legal";

const CATEGORY_SLUGS = new Set([
	"agent-orchestration",
	"multiplayer-coding-agents",
	"parallel-coding-agents",
]);
const LEGAL_SLUGS = new Set([
	"dpa",
	"privacy",
	"security",
	"subprocessors",
	"terms",
]);
const STATIC_PAGE_SLUGS = new Set([
	"enterprise",
	"mcp-install",
	"pricing",
	"team",
]);
const HOME_MARKDOWN = "/index.md";

export function articleSource(
	pathname: string,
): { family: MdxFamily; slug: string } | undefined {
	const match = /^\/(compare|blog|changelog)\/([^/.]+)$/.exec(pathname);
	if (match?.[1] && match[2])
		return { family: match[1] as MdxFamily, slug: match[2] };
	const slug = pathname.slice(1);
	if (CATEGORY_SLUGS.has(slug)) return { family: "category", slug };
	if (LEGAL_SLUGS.has(slug)) return { family: "legal", slug };
}

function splitOutsideQuotes(value: string, separator: string): string[] {
	const parts: string[] = [];
	let part = "";
	let quoted = false;
	for (const char of value) {
		if (char === '"') quoted = !quoted;
		if (char === separator && !quoted) {
			parts.push(part);
			part = "";
		} else part += char;
	}
	return [...parts, part];
}

export function acceptsMarkdown(accept: string | null): boolean {
	if (!accept) return false;
	return splitOutsideQuotes(accept, ",").some((range) => {
		const [type = "", ...parameters] = splitOutsideQuotes(range, ";");
		if (type.trim().toLowerCase() !== "text/markdown") return false;
		const quality = parameters
			.map((parameter) => /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(parameter)?.[1])
			.find((value) => value !== undefined);
		return quality === undefined || Number(quality) > 0;
	});
}

function splitLocale(pathname: string): {
	locale: SupportedLocale;
	path: string;
} {
	const trimmed =
		pathname.length > 1 && pathname.endsWith("/")
			? pathname.slice(0, -1)
			: pathname;
	const [, first = "", ...rest] = trimmed.split("/");
	return isSupportedLocale(first) && first !== "en"
		? { locale: first, path: `/${rest.join("/")}` }
		: { locale: "en", path: trimmed };
}

function rendererPath(path: string): string | undefined {
	if (path === "/") return HOME_MARKDOWN;
	const article = articleSource(path);
	if (article) return `/md/${article.family}/${article.slug}`;
	const slug = path.slice(1);
	if (STATIC_PAGE_SLUGS.has(slug)) return `/md/page/${slug}`;
}

/** The `.md` URL of a page, or undefined when the page has no Markdown twin. */
export function markdownTwinHref(pathname: string): string | undefined {
	const { locale, path } = splitLocale(pathname);
	if (!rendererPath(path)) return undefined;
	if (path === "/") return HOME_MARKDOWN;
	return `${locale === "en" ? "" : `/${locale}`}${path}.md`;
}

/**
 * The internal route that renders a request as Markdown: a `.md` URL of a page
 * with a twin, or that page's own URL when the client lists text/markdown.
 */
export function markdownRewritePath(
	pathname: string,
	accept: string | null,
): string | undefined {
	const explicit = pathname.endsWith(".md");
	if (!explicit && !acceptsMarkdown(accept)) return undefined;
	const { locale, path } = splitLocale(
		explicit ? pathname.slice(0, -3) || "/" : pathname,
	);
	const renderer = rendererPath(path);
	if (!renderer || (explicit && path === "/")) return undefined;
	return renderer === HOME_MARKDOWN ? renderer : `/${locale}${renderer}`;
}

const LOCALE = `/:locale(${SUPPORTED_LOCALES.filter((locale) => locale !== "en").join("|")})`;
const LOCALE_PREFIX = `${LOCALE}?`;
const SLUG_PAGES = [...CATEGORY_SLUGS, ...LEGAL_SLUGS, ...STATIC_PAGE_SLUGS];

/**
 * `next.config` header sources for every page with a Markdown twin and its
 * `.md` URL. Vercel replaces a Vary set by the proxy or stored with a
 * prerendered response, but keeps one from these routes.
 */
export const MARKDOWN_TWIN_HEADER_SOURCES = [
	"/",
	LOCALE,
	HOME_MARKDOWN,
	`${LOCALE_PREFIX}/:family(compare|blog|changelog)/:slug([^/.]+(?:\\.md)?)`,
	`${LOCALE_PREFIX}/:page((?:${SLUG_PAGES.join("|")})(?:\\.md)?)`,
];
