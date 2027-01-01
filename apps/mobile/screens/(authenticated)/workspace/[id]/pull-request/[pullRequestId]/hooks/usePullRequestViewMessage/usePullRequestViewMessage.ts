import { useLingui } from "@lingui/react/macro";
import type { PullRequestView } from "../../utils/pullRequestView";

/** Why the pull request is not on screen. */
export function usePullRequestViewMessage(view: PullRequestView): string {
	const { t } = useLingui();
	switch (view) {
		case "not-connected":
			return t({
				message:
					"Connect your GitHub account to load this pull request as you.",
			});
		case "no-access":
			return t({
				message:
					"You don't have access to this pull request on GitHub, or it no longer exists.",
			});
		case "gone":
			return t({ message: "This pull request is no longer available." });
		default:
			return t({ message: "Could not load this pull request." });
	}
}
