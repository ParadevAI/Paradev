import { PostHog } from "posthog-react-native";
import { env } from "../env";
import { posthogHost } from "./utils/posthogHost";

export const posthogConfig = {
	apiKey: env.EXPO_PUBLIC_POSTHOG_KEY,
	host: posthogHost,
	options: {
		// The PostHog project's replay rules decide which sessions record. A local
		// sessionReplayConfig.sampleRate would override the project's sample rate.
		enableSessionReplay: true,
		debug: env.NODE_ENV === "development",
	},
};

/**
 * Ours rather than the provider's so `registerSuperProperties` below can run at
 * import time. Registering from a provider effect instead loses the app's first
 * $screen: child effects run first, so the screen tracker captures before the
 * properties exist (measured — that event went out with no `app_name`).
 */
export const posthog = new PostHog(posthogConfig.apiKey, {
	host: posthogConfig.host,
	enableSessionReplay: posthogConfig.options.enableSessionReplay,
	// The provider only defaults this on when it builds the client itself.
	captureAppLifecycleEvents: true,
	personProfiles: "identified_only",
});

/** `reset()` clears these along with the anonymous id, so sign-out re-registers. */
export function registerSuperProperties(): void {
	posthog.register({ app_name: "mobile", surface: "mobile" });
}

registerSuperProperties();
