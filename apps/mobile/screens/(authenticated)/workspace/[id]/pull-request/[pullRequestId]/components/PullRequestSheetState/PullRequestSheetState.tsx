import { useLingui } from "@lingui/react/macro";
import { Stack, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { HostReadState } from "../../../../components/HostReadState";
import { usePullRequestViewMessage } from "../../hooks/usePullRequestViewMessage";
import type { PullRequestView } from "../../utils/pullRequestView";

/** A pull request sheet before its pull request is loaded. */
export function PullRequestSheetState({
	title,
	view,
	onRetry,
}: {
	title: string;
	view: PullRequestView;
	onRetry: () => Promise<unknown>;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const message = usePullRequestViewMessage(view);

	return (
		<>
			<Stack.Screen options={{ title }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentInsetAdjustmentBehavior="automatic"
			>
				<HostReadState
					message={message}
					onRetry={onRetry}
					status={view === "loading" ? "pending" : "failed"}
				/>
			</ScrollView>
		</>
	);
}
