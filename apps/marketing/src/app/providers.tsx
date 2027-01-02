"use client";

import type { Messages } from "@lingui/core";
import { DEFAULT_LOCALE, type SupportedLocale } from "@superset/i18n/locales";
import { messages as englishMessages } from "@superset/i18n/messages/en";
import { I18nProvider } from "@superset/i18n/react";
import { LazyMotion } from "framer-motion";

// Components use `m.*` (not `motion.*`) so the framer-motion feature bundle
// loads in this async chunk instead of the critical-path JS
const loadMotionFeatures = () =>
	import("./motion-features").then((mod) => mod.default);

export function Providers({
	children,
	locale,
	messages = locale === DEFAULT_LOCALE ? englishMessages : undefined,
}: {
	children: React.ReactNode;
	// Server-resolved locale, so client components render the same language
	// the server did instead of re-inferring from the browser.
	locale?: SupportedLocale;
	messages?: Messages;
}) {
	return (
		<I18nProvider locale={locale} initialMessages={messages}>
			<LazyMotion features={loadMotionFeatures}>{children}</LazyMotion>
		</I18nProvider>
	);
}
