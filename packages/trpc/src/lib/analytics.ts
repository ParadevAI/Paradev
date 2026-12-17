import { PostHog } from "posthog-node";
import { env } from "../env";

// Singleton — all server-side product event captures go through this client.
// flushAt: 1, flushInterval: 0 mirrors apps/api/src/lib/analytics.ts so we
// don't lose events on short-lived processes (Vercel functions, edge handlers).
export const posthog = new PostHog(env.NEXT_PUBLIC_POSTHOG_KEY, {
	host: env.NEXT_PUBLIC_POSTHOG_HOST,
	flushAt: 1,
	flushInterval: 0,
	featureFlagsRequestTimeoutMs: 10_000,
});

const forcedFlags =
	env.NODE_ENV === "development"
		? new Set(
				env.DEV_FEATURE_FLAGS?.split(",")
					.map((flag) => flag.trim())
					.filter(Boolean),
			)
		: new Set<string>();
if (forcedFlags.size > 0) {
	const read = posthog.isFeatureEnabled.bind(posthog);
	posthog.isFeatureEnabled = (flag, ...rest) =>
		forcedFlags.has(flag) ? Promise.resolve(true) : read(flag, ...rest);
}
