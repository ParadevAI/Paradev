import { useLingui } from "@lingui/react";
import { isSupportedLocale } from "@superset/i18n";
import { localizeHref } from "@/lib/localize-href";

export function useLocalizeHref(): (href: string) => string {
	const { locale } = useLingui().i18n;
	return (href) =>
		isSupportedLocale(locale) ? localizeHref(locale, href) : href;
}
