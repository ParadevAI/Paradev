import { useLingui } from "@lingui/react/macro";
import { Stack, useRouter } from "expo-router";
import { HeaderToolbar } from "@/lib/navigation";
import type { PullRequestReviewer } from "../../../../utils/pullRequest";
import { ReviewersList } from "./components/ReviewersList";

/** The whole review picture, one group per state, worst news first. */
export function ReviewersSheet({
	reviewers,
}: {
	reviewers: PullRequestReviewer[];
}) {
	const { t } = useLingui();
	const router = useRouter();

	return (
		<>
			<Stack.Screen
				options={{
					title: t({ message: "Reviewers" }),
				}}
			/>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({
						message: "Close",
					})}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ReviewersList reviewers={reviewers} />
		</>
	);
}
