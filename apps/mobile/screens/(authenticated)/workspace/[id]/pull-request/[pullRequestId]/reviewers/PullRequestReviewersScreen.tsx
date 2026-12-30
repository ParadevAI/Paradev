import { useLingui } from "@lingui/react/macro";
import { PullRequestSheetState } from "../components/PullRequestSheetState";
import { ReviewersSheet } from "../components/ReviewersSheet";
import { usePullRequestRoute } from "../usePullRequestRoute";

/** The reviewers sheet, presented as a sheet route. */
export function PullRequestReviewersScreen() {
	const { t } = useLingui();
	const { detail, view, refetch } = usePullRequestRoute();
	if (!detail)
		return (
			<PullRequestSheetState
				onRetry={refetch}
				title={t({ message: "Reviewers" })}
				view={view}
			/>
		);
	return <ReviewersSheet reviewers={detail.reviewers} />;
}
