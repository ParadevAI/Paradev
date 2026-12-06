import * as Sentry from "@sentry/nextjs";
import { POSTHOG_COOKIE_NAME } from "@superset/shared/constants";
import {
	maskRecordingEvents,
	POSTHOG_PRIVACY_CONFIG,
	scrubExceptionPaths,
	stripLinkTargets,
} from "@superset/shared/posthog-privacy";
import {
	SENTRY_DENY_URLS,
	SENTRY_IGNORE_ERRORS,
} from "@superset/shared/sentry";
import posthog from "posthog-js";

import { env } from "@/env";
import { registerBaseProperties } from "@/lib/posthog-client";
import { sanitizePosthogEvent } from "@/lib/sanitize-posthog-event";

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
	custom_campaign_params: ["utm_id", "matchtype"],
	persistence: "cookie",
	persistence_name: POSTHOG_COOKIE_NAME,
	...POSTHOG_PRIVACY_CONFIG,
	before_send: [
		sanitizePosthogEvent,
		maskRecordingEvents,
		stripLinkTargets,
		scrubExceptionPaths,
	],
});

registerBaseProperties();

Sentry.init({
	// Only fills the envelope header: the /monitoring rewrite carries the Sazabi key.
	dsn: "https://sazabi@sazabi.invalid/0",
	tunnel: "/monitoring",
	environment: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
	enabled: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT === "production",
	replaysSessionSampleRate: 0,
	replaysOnErrorSampleRate: 0,
	sendDefaultPii: true,
	debug: false,
	integrations: (defaults) => [
		// Sazabi stores each session update as an empty record and has no release health.
		...defaults.filter((integration) => integration.name !== "BrowserSession"),
		// Drops events whose stacks contain no frames from our bundles (extension
		// and wallet-injected code). Requires applicationKey in next.config.ts.
		Sentry.thirdPartyErrorFilterIntegration({
			filterKeys: ["superset-web"],
			behaviour: "drop-error-if-exclusively-contains-third-party-frames",
		}),
	],
	ignoreErrors: SENTRY_IGNORE_ERRORS,
	denyUrls: SENTRY_DENY_URLS,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
