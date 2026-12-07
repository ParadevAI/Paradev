import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { posthog } from "@/lib/posthog";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { OptionRow } from "@/screens/(authenticated)/components/OptionRow";
import { useAgentLaunchPreferences } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useMachineHostUrl } from "@/screens/(authenticated)/hooks/useMachineHostUrl";

/**
 * One group of the model catalog — the pinned releases the main list keeps
 * behind a row. Picking returns to that list with the pick shown on the row.
 */
export function ModelGroupScreen() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { presetId, group, machineId, agent, projectId } =
		useLocalSearchParams<{
			presetId?: string;
			machineId?: string;
			projectId?: string;
			agent?: string;
			group?: string;
		}>();
	const hostUrl = useMachineHostUrl(machineId);
	const launchPresetId = presetId || null;
	const { models, model } = useAgentLaunchPreferences(launchPresetId, {
		hostUrl,
		projectId,
		agent,
	});
	const setModel = useNewSessionPreferencesStore((state) => state.setModel);
	const options = (models ?? []).filter((option) => option.group === group);

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentContainerStyle={{
				flexGrow: 1,
				paddingTop: 8,
				paddingBottom: insets.bottom + 8,
			}}
		>
			<Stack.Screen options={{ title: group ?? "" }} />
			{options.map((option) => (
				<OptionRow
					key={option.id}
					label={option.label}
					isSelected={option.id === model?.id}
					onPress={() => {
						if (!launchPresetId) return;
						setModel(launchPresetId, option.id);
						posthog.capture("new_session_model_selected", {
							agent: launchPresetId,
							model: option.id,
						});
						router.back();
					}}
					phLabel="new-session-model-row"
				/>
			))}
		</ScrollView>
	);
}
