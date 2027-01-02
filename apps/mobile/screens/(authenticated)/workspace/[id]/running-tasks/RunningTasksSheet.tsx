import { useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { HeaderToolbar } from "@/lib/navigation";
import { HostReadState } from "../components/HostReadState";
import { useWorkspaceHostUrl } from "../hooks/useWorkspaceHostUrl";
import { SessionRunningTasks } from "./components/SessionRunningTasks";

export function RunningTasksSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const { id, session } = useLocalSearchParams<{
		id: string;
		session: string;
	}>();
	const { host } = useWorkspaceHost(id);
	const { hostUrl, isResolving, retryHost } = useWorkspaceHostUrl(id);

	return (
		<>
			<Stack.Screen options={{ title: t({ message: "Running tasks" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="px-4 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				{host && hostUrl ? (
					<SessionRunningTasks
						host={host}
						hostUrl={hostUrl}
						sessionId={session}
					/>
				) : (
					<HostReadState
						message={t({ message: "Could not load the running tasks." })}
						onRetry={retryHost}
						status={isResolving ? "pending" : "failed"}
					/>
				)}
			</ScrollView>
		</>
	);
}
