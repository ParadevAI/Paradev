import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Box } from "lucide-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "@/components/ui/icon";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { ProjectAvatar } from "@/screens/(authenticated)/(home)/filter/components/ProjectAvatar";
import {
	CLOUD_TARGET_ID,
	type NewChatTarget,
	useNewChatTargets,
} from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";

export function ProjectPickerScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const params = useLocalSearchParams<{
		placeId?: string;
		selectedKey?: string;
	}>();
	const { targets, selectedTarget, targetsAnswer, retryTargets } =
		useNewChatTargets([], params.placeId || null);
	const selectedKey = params.selectedKey || selectedTarget?.key;
	const setProject = useNewSessionPreferencesStore((state) => state.setProject);

	const select = (target: NewChatTarget) => {
		setProject(target.machineId, target.projectId);
		posthog.capture("new_session_project_selected", {
			project_id:
				target.kind === "cloud" && target.projectId !== null
					? CLOUD_TARGET_ID
					: target.projectId,
			target_kind: target.kind,
		});
		router.back();
	};

	const renderRow = (target: NewChatTarget) => (
		<Pressable
			key={target.key}
			onPress={() => select(target)}
			className="flex-row items-center gap-2.5 py-2.5"
			ph-label="new-session-project-row"
		>
			{target.projectId === null ? (
				<View className="size-8 items-center justify-center">
					<Icon as={Box} className="text-muted-foreground size-5" />
				</View>
			) : (
				<ProjectAvatar
					name={target.projectName}
					iconUrl={target.projectIconUrl}
					size={32}
				/>
			)}
			<Text
				className="flex-1 text-sm font-medium"
				style={{ color: theme.foreground }}
			>
				{target.projectName}
			</Text>
			{target.key === selectedKey ? (
				<Ionicons name="checkmark-circle" size={18} color={theme.primary} />
			) : null}
		</Pressable>
	);

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentContainerStyle={{
				flexGrow: 1,
				paddingTop: 8,
				paddingBottom: insets.bottom + 8,
			}}
		>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({ message: "Close" })}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{targetsAnswer === "answered" && targets.length === 0 ? (
				<Text
					className="py-6 text-center text-sm"
					style={{ color: theme.mutedForeground }}
				>
					<Trans>No projects available</Trans>
				</Text>
			) : null}
			{targets.map(renderRow)}
			{targetsAnswer === "loading" ? (
				<View className="items-center py-6">
					<Spinner />
				</View>
			) : null}
			{targetsAnswer === "failed" ? (
				<LoadFailedNotice
					message={t({ message: "Could not load projects" })}
					onRetry={retryTargets}
				/>
			) : null}
		</ScrollView>
	);
}
