import type { Messages } from "@lingui/core";
import { DEFAULT_LOCALE } from "@superset/i18n/locales";

export function inlineMessages({
	locale,
	messages,
}: {
	locale: string;
	messages: Messages;
}): Messages | undefined {
	return locale === DEFAULT_LOCALE ? undefined : messages;
}
