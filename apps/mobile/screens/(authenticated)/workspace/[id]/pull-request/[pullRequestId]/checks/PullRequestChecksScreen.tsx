import { useLingui } from "@lingui/react/macro";
import { router } from "expo-router";
import { ChecksSheet } from "../components/ChecksSheet";
import { PullRequestSheetState } from "../components/PullRequestSheetState";
import { usePullRequestRoute } from "../usePullRequestRoute";

/** The checks sheet, presented as a sheet route the way the app's others are. */
export function PullRequestChecksScreen() {
	const { t } = useLingui();
	const { detail, workspaceId, pullNumber, view, refetch } =
		usePullRequestRoute();
	if (!detail)
		return (
			<PullRequestSheetState
				onRetry={refetch}
				title={t({ message: "Checks" })}
				view={view}
			/>
		);
	return (
		<ChecksSheet
			checks={detail.checks}
			onOpenCheck={(check) =>
				router.push({
					pathname: "/workspace/[id]/pull-request/[pullRequestId]/check",
					params: {
						id: workspaceId ?? "",
						pullRequestId: String(pullNumber),
						name: check.name,
					},
				})
			}
		/>
	);
}
