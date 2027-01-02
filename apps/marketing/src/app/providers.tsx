"use client";

import type { Messages } from "@lingui/core";
import { DEFAULT_LOCALE, type SupportedLocale } from "@superset/i18n/locales";
import { messages as englishMessages } from "@superset/i18n/messages/en";
import { I18nProvider } from "@superset/i18n/react";
import { type FeatureBundle, LazyMotion } from "framer-motion";
import { startTransition, useEffect, useState } from "react";

const stillLoading = () => new Promise<never>(() => {});

// Components use `m.*` (not `motion.*`) so the framer-motion feature bundle
// loads in this async chunk instead of the critical-path JS
function useMotionFeatures() {
	const [features, setFeatures] = useState<FeatureBundle>();
	useEffect(() => {
		void import("./motion-features").then((mod) =>
			// Outside a transition, this update makes React hydrate the whole page at once
			startTransition(() => setFeatures(mod.default)),
		);
	}, []);
	return features ?? stillLoading;
}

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
	const motionFeatures = useMotionFeatures();
	return (
		<I18nProvider locale={locale} initialMessages={messages}>
			<LazyMotion features={motionFeatures}>{children}</LazyMotion>
		</I18nProvider>
	);
}
