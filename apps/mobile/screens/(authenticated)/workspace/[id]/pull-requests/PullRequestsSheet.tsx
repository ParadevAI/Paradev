import { useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, ScrollView } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { HeaderToolbar } from "@/lib/navigation";
import { HostReadState } from "../components/HostReadState";
import { useWorkspacePullRequestHistory } from "../hooks/useWorkspacePullRequest";
import { PULL_REQUEST_STATUS, pullRequestStatus } from "../utils/pullRequest";
import { RowDiffstat } from "./components/RowDiffstat";

// Diffstat is one GitHub call per row; only the newest rows get one, so a
// long-lived workspace's history cannot fan out unbounded on open.
const DIFFSTAT_ROW_LIMIT = 20;

/**
 * Every pull request this workspace has produced, current first, then newest
 * first.
 *
 * The state is carried by the leading glyph alone: with the number and title on
 * one line and the diffstat opposite, a status word would be a third thing
 * competing for the row.
 */
export function PullRequestsSheet() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const { pullRequests, status, refetch } = useWorkspacePullRequestHistory(
		id ?? null,
	);

	return (
		<>
			<Stack.Screen
				options={{
					title: t({
						message: "Pull Requests",
					}),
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
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-4 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				{status !== "ready" ? (
					<HostReadState
						message={t({ message: "Could not load the pull requests." })}
						onRetry={refetch}
						status={status}
					/>
				) : null}
				{pullRequests.map((pullRequest, index) => {
					const { icon, ink } =
						PULL_REQUEST_STATUS[pullRequestStatus(pullRequest)];
					return (
						<Pressable
							accessibilityLabel={t({
								message: `Pull request #${pullRequest.prNumber}`,
							})}
							accessibilityRole="button"
							className="flex-row items-center gap-3 py-3 active:opacity-60"
							key={pullRequest.key}
							onPress={() =>
								router.replace({
									pathname: "/workspace/[id]/pull-request/[pullRequestId]",
									params: {
										id: id ?? "",
										pullRequestId: String(pullRequest.prNumber),
										owner: pullRequest.repoOwner,
										repo: pullRequest.repoName,
									},
								})
							}
						>
							<Icon
								as={icon}
								className={`size-[18px] ${ink}`}
								strokeWidth={1.75}
							/>
							<Text className="flex-1 text-[15px]" numberOfLines={2}>
								#{pullRequest.prNumber} {pullRequest.title}
							</Text>
							<RowDiffstat
								enabled={index < DIFFSTAT_ROW_LIMIT}
								pullRequest={pullRequest}
							/>
							<Icon
								as={ChevronRight}
								className="text-muted-foreground/60 size-4"
							/>
						</Pressable>
					);
				})}
			</ScrollView>
		</>
	);
}
