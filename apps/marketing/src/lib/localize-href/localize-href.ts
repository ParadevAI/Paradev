import { isSupportedLocale, type SupportedLocale } from "@superset/i18n";
import { COMPANY } from "@superset/shared/constants";

export function localizeHref(locale: SupportedLocale, href: string): string;
export function localizeHref(
	locale: SupportedLocale,
	href: string | undefined,
): string | undefined;
export function localizeHref(
	locale: SupportedLocale,
	href: string | undefined,
): string | undefined {
	if (!href || locale === "en" || href.startsWith("//")) return href;
	let local = href;
	if (/^https?:\/\//.test(href)) {
		const url = new URL(href);
		if (url.origin !== new URL(COMPANY.MARKETING_URL).origin) return href;
		local = `${url.pathname}${url.search}${url.hash}`;
	}
	if (!local.startsWith("/")) return href;
	const pathname = local.split(/[?#]/)[0] ?? "/";
	const first = pathname.split("/")[1];
	if (
		(first && isSupportedLocale(first)) ||
		/\.[a-z0-9]+$/i.test(pathname) ||
		/^\/(api|_next|_vercel|images|videos|fonts|assets)(\/|$)/.test(pathname)
	)
		return href;
	return `/${locale}${pathname === "/" ? local.slice(1) : local}`;
}
