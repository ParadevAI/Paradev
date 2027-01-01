import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { History, SquareTerminal } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { hostServiceUrl } from "@/lib/host-service/client";
import { HeaderToolbar } from "@/lib/navigation";
import { AgentMark } from "@/screens/(authenticated)/(home)/new-session/agent";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { useAgentLaunchDescriptions } from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { useLaunchSession } from "../hooks/useLaunchSession";
import { ResumeChatList } from "./components/ResumeChatList";

/**
 * Bottom sheet for + when no agents are cached — the host's agent presets and a
 * plain shell — and, with `resume` set, for "Resume a chat". An agent
 * launches with the model and effort the home composer remembered for it,
 * shown under its name so the row says what it starts.
 */
export function NewSessionSheet() {
	const { t } = useLingui();
	const { id, resume } = useLocalSearchParams<{
		id: string;
		resume?: string;
	}>();
	const router = useRouter();
	const theme = useTheme();
	const { host, cloud, isResolving } = useWorkspaceHost(id ?? null);
	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;

	const presetsQuery = useHostAgentConfigs({
		machineId: host?.machineId ?? cloud?.id ?? null,
		hostUrl,
	});
	const presets = presetsQuery.data ?? [];
	const launchDescriptions = useAgentLaunchDescriptions(presetsQuery.data);

	const { launch: launchSession, launchingKey: startingKey } = useLaunchSession(
		{
			workspaceId: id ?? null,
			hostUrl,
			hostMachineId: host?.machineId ?? null,
			cloudId: cloud?.id ?? null,
		},
	);
	const [heldKey, setHeldKey] = useState<string | null>(null);
	const launchingKey = startingKey ?? heldKey;

	let notice: string | null = null;
	let isLoading = false;
	let canRetry = false;
	if (!host && presets.length === 0) {
		if (isResolving) isLoading = true;
		else
			notice = t({
				message: "Could not reach this workspace's machine",
			});
	} else if (presets.length === 0) {
		if (presetsQuery.isError) {
			notice = t({
				message: "Could not load presets from the host",
			});
			canRetry = true;
		} else if (presetsQuery.isPending) {
			isLoading = true;
		} else {
			notice = t({
				message: "No agents configured on this machine",
			});
		}
	}

	const launch = async (preset: (typeof presets)[number] | null) => {
		if (launchingKey !== null) return;
		const launched = await launchSession(preset);
		if (!launched) return;
		const { terminalId, fresh } = launched;
		setHeldKey(preset?.presetId ?? "shell");
		router.dismissTo(
			`/(authenticated)/workspace/${id}?tab=${terminalId}${fresh ? `&fresh=${terminalId}` : ""}`,
		);
	};

	if (resume) return <ResumeChatList />;

	const spinner = <ActivityIndicator size="small" />;

	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerClassName="px-5 pb-8"
			contentInsetAdjustmentBehavior="automatic"
		>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({
						message: "Close",
					})}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{isLoading ? <View className="items-center py-8">{spinner}</View> : null}
			{notice ? (
				<View className="items-center gap-3 py-8">
					<Text className="text-muted-foreground text-sm">{notice}</Text>
					{canRetry ? (
						<Button
							size="sm"
							variant="secondary"
							onPress={() => void presetsQuery.refetch()}
						>
							<Text>
								<Trans>Try again</Trans>
							</Text>
						</Button>
					) : null}
				</View>
			) : null}
			{presets.map((preset) => (
				<ListRow
					key={preset.id}
					icon={
						<AgentMark
							agentId={preset.iconId ?? preset.presetId}
							size={19}
							color={theme.mutedForeground}
						/>
					}
					label={preset.label}
					subtitle={launchDescriptions.get(preset.id)}
					trailing={launchingKey === preset.presetId ? spinner : undefined}
					onPress={() => void launch(preset)}
				/>
			))}
			{presets.length > 0 ? (
				<ListRow
					icon={<SquareTerminal size={19} color={theme.mutedForeground} />}
					label={t({ message: "Shell" })}
					trailing={launchingKey === "shell" ? spinner : undefined}
					onPress={() => void launch(null)}
				/>
			) : null}
			{host ? (
				<ListRow
					icon={<History size={19} color={theme.mutedForeground} />}
					label={t({ message: "Resume a chat" })}
					onPress={() => router.setParams({ resume: "1" })}
					isLast
				/>
			) : null}
		</ScrollView>
	);
}
