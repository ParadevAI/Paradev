import { useLingui } from "@lingui/react/macro";
import { type Href, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderToolbar } from "@/lib/navigation";
import { posthog } from "@/lib/posthog";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useAgentLaunchPreferences } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { AgentOptionsList } from "./components/AgentOptionsList";

/**
 * An agent's launch settings on one screen: the model, with the older pinned
 * releases a level down, and the reasoning effort under it. A pick sticks
 * immediately as the agent's remembered pick.
 */
export function AgentOptionsScreen({
	groupHref,
}: {
	/** Where a "Pinned releases ›" row goes — this stack's group screen. */
	groupHref: (params: {
		presetId: string;
		group: string;
		hostUrl?: string;
		projectId?: string;
		agent?: string;
	}) => Href;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { presetId, agentLabel, hostUrl, agent, projectId } =
		useLocalSearchParams<{
			presetId?: string;
			hostUrl?: string;
			projectId?: string;
			agent?: string;
			agentLabel?: string;
		}>();
	const launchPresetId = presetId || null;
	const { models, model, efforts, effort } = useAgentLaunchPreferences(
		launchPresetId,
		{ hostUrl, agent, projectId },
	);
	const setModel = useNewSessionPreferencesStore((state) => state.setModel);
	const setEffort = useNewSessionPreferencesStore((state) => state.setEffort);

	const pickModel = (id: string) => {
		if (!launchPresetId) return;
		setModel(launchPresetId, id);
		posthog.capture("new_session_model_selected", {
			agent: launchPresetId,
			model: id,
		});
	};
	const pickEffort = (id: string) => {
		if (!launchPresetId) return;
		setEffort(launchPresetId, id);
		posthog.capture("new_session_effort_selected", {
			agent: launchPresetId,
			effort: id,
		});
	};

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentContainerStyle={{
				flexGrow: 1,
				paddingBottom: insets.bottom + 8,
			}}
		>
			<Stack.Screen
				options={{ title: agentLabel || t({ message: "Model" }) }}
			/>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({ message: "Close" })}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<AgentOptionsList
				models={models}
				model={model}
				efforts={efforts}
				effort={effort}
				onPickModel={pickModel}
				onPickEffort={pickEffort}
				onOpenGroup={(group) =>
					router.push(
						groupHref({
							presetId: launchPresetId ?? "",
							group,
							hostUrl,
							projectId,
							agent,
						}),
					)
				}
			/>
		</ScrollView>
	);
}
