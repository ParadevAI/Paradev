import { track } from "renderer/lib/analytics";

export type ProOnboardingView = "github" | "agent" | "start";

/** The activation funnel starts on a page view under `/onboarding/pro/`, so each onboarding view sends one. */
export function trackProOnboardingView(view: ProOnboardingView): void {
	const path = `/onboarding/pro/${view}`;
	track("$pageview", { $current_url: path, $pathname: path, flow: "pro" });
}
