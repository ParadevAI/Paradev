import { Trans, useLingui } from "@lingui/react/macro";
import { presetForAnyHarness } from "@superset/chat/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SquareTerminal } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { HeaderToolbar } from "@/lib/navigation";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { AgentMark } from "@/screens/(authenticated)/(home)/new-session/agent";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import {
	agentLaunchPresetId,
	describeAgentLaunchPreferences,
	resolveAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { useLaunchSession } from "../hooks/useLaunchSession";
import { openDesktopChatTab } from "../utils/openDesktopChatTab";
import { resumeChat } from "../utils/resumeChat";

/**
 * Bottom sheet for + when no agents are cached, and for "Resume a chat" — the
 * host's agent presets, a plain shell and the chats to resume. An agent
 * launches with the model and effort the home composer remembered for it,
 * shown under its name so the row says what it starts.
 */
export function NewSessionSheet() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const theme = useTheme();
	const queryClient = useQueryClient();
	const { workspace, host, cloud, isResolving } = useWorkspaceHost(id ?? null);
	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;

	const presetsQuery = useHostAgentConfigs({
		machineId: host?.machineId ?? cloud?.id ?? null,
		hostUrl,
	});
	const presets = presetsQuery.data ?? [];
	const endedChatsQuery = useQuery({
		queryKey: ["chat-v3", "ended", hostUrl, workspace?.id],
		enabled: !!hostUrl && !!workspace,
		queryFn: async () => {
			if (!hostUrl || !workspace) return [];
			const rows = await getChatTransport(hostUrl).listSessions({
				workspaceId: workspace.id,
				limit: 20,
			});
			const running = new Set(
				rows.flatMap((row) =>
					row.live && row.harnessSessionId ? [row.harnessSessionId] : [],
				),
			);
			return rows
				.filter(
					(row) =>
						row.live === false &&
						row.harnessSessionId &&
						!running.has(row.harnessSessionId),
				)
				.slice(0, 5);
		},
	});
	const endedChats = endedChatsQuery.data ?? [];
	const modelByAgent = useNewSessionPreferencesStore(
		(state) => state.modelByAgent,
	);
	const effortByAgent = useNewSessionPreferencesStore(
		(state) => state.effortByAgent,
	);
	const launchFor = (preset: (typeof presets)[number]) =>
		resolveAgentLaunchPreferences(
			agentLaunchPresetId(preset),
			modelByAgent,
			effortByAgent,
		);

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

	const resume = async (chat: (typeof endedChats)[number]) => {
		if (!workspace || !hostUrl || !chat.harnessSessionId) return;
		if (launchingKey !== null) return;
		setHeldKey(chat.sessionId);
		try {
			const sessionId = await resumeChat({
				transport: getChatTransport(hostUrl),
				workspaceId: workspace.id,
				chat: { ...chat, harnessSessionId: chat.harnessSessionId },
				commandId: randomUUID(),
			});
			openDesktopChatTab(
				getHostServiceClientByUrl(hostUrl),
				workspace.id,
				sessionId,
			);
			if (host) {
				void queryClient.invalidateQueries({
					queryKey: getHostTerminalsQueryKey(host.machineId),
				});
			}
			router.dismissTo(
				`/(authenticated)/workspace/${workspace.id}?tab=${sessionId}`,
			);
		} catch (error) {
			setHeldKey(null);
			Alert.alert(
				t({ message: "Could not resume the chat" }),
				errorCopy(error),
			);
		}
	};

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
					subtitle={
						describeAgentLaunchPreferences(launchFor(preset)) ?? undefined
					}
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
					isLast
				/>
			) : null}
			{endedChats.length > 0 ? (
				<View className="pt-6">
					<Text className="text-muted-foreground px-1 pb-2 text-xs font-medium">
						<Trans>Resume a chat</Trans>
					</Text>
					{endedChats.map((chat, index) => {
						const agentId = presetForAnyHarness(chat.harness) ?? null;
						return (
							<ListRow
								key={chat.sessionId}
								icon={
									<AgentMark
										agentId={agentId ?? chat.harness}
										size={19}
										color={theme.mutedForeground}
									/>
								}
								label={chat.title ?? agentId ?? chat.harness}
								trailing={launchingKey === chat.sessionId ? spinner : undefined}
								onPress={() => void resume(chat)}
								isLast={index === endedChats.length - 1}
							/>
						);
					})}
				</View>
			) : null}
		</ScrollView>
	);
}
