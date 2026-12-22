import { track } from "renderer/lib/analytics";

export type ProOnboardingView = "welcome" | "github" | "agent" | "start";

/** The activation funnel starts on a page view under `/onboarding/pro/`, so each onboarding view sends one. */
export function trackProOnboardingView(
	view: ProOnboardingView,
	organizationId: string | null,
	properties: Record<string, unknown> = {},
): void {
	const path = `/onboarding/pro/${view}`;
	track("$pageview", {
		$current_url: path,
		$pathname: path,
		flow: "pro",
		...properties,
		...(organizationId ? { $groups: { organization: organizationId } } : {}),
	});
}
