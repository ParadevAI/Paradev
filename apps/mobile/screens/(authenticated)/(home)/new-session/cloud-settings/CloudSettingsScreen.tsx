import { useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { billingRefusal } from "@/lib/errors";
import { HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { queryAnswer } from "@/lib/query";
import {
	CLOUD_TARGET_ID,
	useNewChatTargets,
} from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useCloudSettings } from "@/screens/(authenticated)/(home)/hooks/useCloudSettings";
import { CloudSettingsOptions } from "./components/CloudSettingsOptions";
import { currentCloudProject } from "./utils/currentCloudProject";

/** What the next cloud session starts from and runs on: its base branch and machine size. */
export function CloudSettingsScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { projectId } = useLocalSearchParams<{ projectId?: string }>();
	const { targets } = useNewChatTargets([], CLOUD_TARGET_ID);
	const savedProject = useNewSessionPreferencesStore(
		(state) => state.projectByPlace[CLOUD_TARGET_ID],
	);
	const settings = useCloudSettings(
		currentCloudProject({
			projectIds: targets.map((target) => target.projectId),
			saved: savedProject,
			openedWith: projectId || null,
		}),
	);
	const { environmentsQuery, repositoryId, defaultBranch, sizes } = settings;

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 8 }}
		>
			<HeaderToolbar placement="right">
				<HeaderToolbar.Button
					icon="confirm"
					accessibilityLabel={t({ message: "Done" })}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<CloudSettingsOptions
				branch={settings.branch}
				environments={queryAnswer([environmentsQuery])}
				environmentsRefusal={
					billingRefusal(environmentsQuery.error)?.message ?? null
				}
				sizes={sizes.options}
				size={settings.size}
				sizesFailed={sizes.failed}
				canReset={settings.changed}
				onOpenBranches={() =>
					router.push({
						pathname: "/(authenticated)/(home)/new-session/branch",
						params: {
							repositoryId: repositoryId ?? "",
							defaultBranch: defaultBranch ?? "",
						},
					})
				}
				onPickSize={(size) => {
					settings.pickSize(size);
					posthog.capture("new_session_machine_size_selected", {
						machine_size: size,
					});
				}}
				onRetryEnvironments={() => void environmentsQuery.refetch()}
				onRetrySizes={sizes.refetch}
				onReset={settings.reset}
			/>
		</ScrollView>
	);
}
