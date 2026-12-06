import { POSTHOG_COOKIE_NAME } from "@superset/shared/constants";
import type { PostHog } from "posthog-js";

import { env } from "@/env";
import {
	CUSTOM_CAMPAIGN_PARAMS,
	campaignProperties,
} from "@/lib/analytics/campaign";
import { onConsentChange } from "@/lib/analytics/consent";
import { geoProperties, readDocumentGeo } from "@/lib/analytics/geo";
import { setAnonymousPosthog, setPosthogInstance } from "@/lib/analytics/lazy";
import {
	createPosthogStarter,
	type PosthogMode,
} from "@/lib/analytics/posthog-start";

// posthog-js and @sentry/nextjs together add ~200KiB to the initial bundle,
// which tanks the Lighthouse LCP on throttled mobile. Both are dynamically
// imported once the page has loaded (or on first interaction, whichever comes
// first) so they stay off the critical rendering path. Analytics calls made
// before then are queued via withPosthog().

type SentryClient = typeof import("@sentry/nextjs");

let sentryClient: SentryClient | null = null;
let started = false;

function startPosthog(posthog: PostHog, mode: PosthogMode) {
	if (mode === "cookieless") {
		startCookielessPosthog(posthog);
		return;
	}

	posthog.init(env.NEXT_PUBLIC_POSTHOG_KEY, {
		api_host: "/ingest",
		ui_host: "https://us.posthog.com",
		defaults: "2025-11-30",
		capture_pageview: "history_change",
		capture_pageleave: true,
		capture_exceptions: true,
		debug: false,
		cross_subdomain_cookie: true,
		person_profiles: "always",
		custom_campaign_params: CUSTOM_CAMPAIGN_PARAMS,
		persistence: "cookie",
		persistence_name: POSTHOG_COOKIE_NAME,
		disable_session_recording: true,
	});
	if (posthog.has_opted_out_capturing()) {
		posthog.opt_in_capturing({ captureEventName: false });
	}

	registerPageProperties(posthog);
	setPosthogInstance(posthog);
}

function startCookielessPosthog(posthog: PostHog) {
	posthog.toolbar.maybeLoadToolbar = () => false;
	posthog.init(env.NEXT_PUBLIC_POSTHOG_KEY, {
		api_host: "/ingest",
		ui_host: "https://us.posthog.com",
		defaults: "2025-11-30",
		cookieless_mode: "always",
		persistence: "memory",
		disable_persistence: true,
		capture_pageview: "history_change",
		capture_pageleave: true,
		autocapture: {
			capture_copied_text: false,
			element_attribute_ignorelist: ["value"],
		},
		capture_exceptions: true,
		capture_heatmaps: true,
		capture_dead_clicks: false,
		capture_performance: false,
		custom_campaign_params: CUSTOM_CAMPAIGN_PARAMS,
		save_campaign_params: false,
		mask_personal_data_properties: true,
		disable_session_recording: true,
		disable_surveys: true,
		disable_conversations: true,
		disable_product_tours: true,
		disable_web_experiments: true,
		advanced_disable_flags: true,
		person_profiles: "never",
	});
	posthog.clear_opt_in_out_capturing();
	registerPageProperties(posthog);
	posthog.register({
		...campaignProperties(window.location.search),
		...geoProperties(readDocumentGeo()),
	});
	setAnonymousPosthog(posthog);
}

function registerPageProperties(posthog: PostHog) {
	posthog.register({
		app_name: "marketing",
		domain: window.location.hostname,
		// The URL decides the language (bare paths are English); the server
		// writes the resolved locale into <html lang>, and every language
		// switch is a full navigation that re-runs this init.
		app_locale: document.documentElement.lang,
		app_locale_source: "url",
	});
}

const initPosthog = createPosthogStarter(
	async () => (await import("posthog-js")).default,
	startPosthog,
);

async function initSentry() {
	const [Sentry, { SENTRY_DENY_URLS, SENTRY_IGNORE_ERRORS }] =
		await Promise.all([
			import("@sentry/nextjs"),
			import("@superset/shared/sentry"),
		]);

	Sentry.init({
		// Only fills the envelope header: the /monitoring rewrite carries the Sazabi key.
		dsn: "https://sazabi@sazabi.invalid/0",
		tunnel: "/monitoring",
		environment: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
		enabled: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT === "production",
		replaysSessionSampleRate: 0,
		replaysOnErrorSampleRate: 0,
		sendDefaultPii: true,
		integrations: (defaults) => [
			// Sazabi stores each session update as an empty record and has no release health.
			...defaults.filter(
				(integration) => integration.name !== "BrowserSession",
			),
			Sentry.thirdPartyErrorFilterIntegration({
				filterKeys: ["superset-marketing"],
				behaviour: "drop-error-if-exclusively-contains-third-party-frames",
			}),
		],
		ignoreErrors: SENTRY_IGNORE_ERRORS,
		denyUrls: SENTRY_DENY_URLS,
		debug: false,
	});

	sentryClient = Sentry;
}

function start() {
	if (started) return;
	started = true;
	void initPosthog();
	void initSentry();
	onConsentChange(() => void initPosthog());
}

function scheduleIdle() {
	if ("requestIdleCallback" in window) {
		requestIdleCallback(start, { timeout: 3000 });
	} else {
		setTimeout(start, 1500);
	}
}

if (document.readyState === "complete") {
	scheduleIdle();
} else {
	window.addEventListener("load", scheduleIdle, { once: true });
}
// Don't lose events from visitors who interact before the idle load fires
window.addEventListener("pointerdown", start, { once: true, capture: true });
window.addEventListener("keydown", start, { once: true, capture: true });

export function onRouterTransitionStart(
	href: string,
	navigationType: string,
): void {
	sentryClient?.captureRouterTransitionStart(href, navigationType);
}
