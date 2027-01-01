import type { githubAccessFailure } from "@/lib/github-connection";

export type PullRequestView =
	| "loading"
	| "content"
	| "not-connected"
	| "no-access"
	| "gone"
	| "failed";

/**
 * GitHub refusing this person is an answer and replaces the pull request. Any
 * other failure is not, so what is already loaded stays.
 */
export function pullRequestView(state: {
	hasDetail: boolean;
	isLoading: boolean;
	access: ReturnType<typeof githubAccessFailure>;
	pullNumber: number | null;
	/** The workspace's project answered and is not on GitHub. */
	hasNoRepo: boolean;
}): PullRequestView {
	if (state.pullNumber === null) return "gone";
	if (state.access) return state.access;
	if (state.hasDetail) return "content";
	if (state.isLoading) return "loading";
	return state.hasNoRepo ? "gone" : "failed";
}
