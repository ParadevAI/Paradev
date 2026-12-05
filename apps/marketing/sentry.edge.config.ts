import { makeFetchTransport } from "@sentry/browser";
import * as Sentry from "@sentry/nextjs";
import { sazabiSentryTransport } from "@superset/shared/sazabi-sentry-transport";

import { env } from "@/env";

Sentry.init({
	dsn: env.NEXT_PUBLIC_SENTRY_DSN_MARKETING,
	transport: sazabiSentryTransport(
		makeFetchTransport,
		env.NEXT_PUBLIC_SENTRY_DSN_MARKETING,
		env.SAZABI_SENTRY_DSN,
	),
	environment: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
	enabled: env.NEXT_PUBLIC_SENTRY_ENVIRONMENT === "production",
	sendDefaultPii: true,
	debug: false,
});
