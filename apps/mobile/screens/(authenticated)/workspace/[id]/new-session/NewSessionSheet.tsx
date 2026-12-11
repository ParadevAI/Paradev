import { Trans, useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset, presetForAnyHarness } from "@superset/chat/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SquareTerminal } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { HeaderToolbar } from "@/lib/navigation";
import { sandboxHostUrlFor } from "@/lib/sandbox-access";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { AgentMark } from "@/screens/(authenticated)/(home)/new-session/agent";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import {
	USER_SETTINGS_QUERY_KEY,
	useResolveAcpChatEnabled,
} from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import {
	agentLaunchPresetId,
	describeAgentLaunchPreferences,
	resolveAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { usePendingChatLaunchStore } from "@/screens/(authenticated)/stores/pendingChatLaunchStore";
import { usePendingPromptsStore } from "../stores/pendingPromptsStore";
import { startChat } from "../utils/chatStarts";
import { openDesktopChatTab } from "../utils/openDesktopChatTab";
import { resumeChat } from "../utils/resumeChat";
import { acpChatAtLaunch } from "./utils/acpChatAtLaunch";
import { draftAfterFailedStart } from "./utils/draftAfterFailedStart";

/**
 * Bottom sheet for the tab strip's + — the host's agent presets plus a plain
 * shell, each row launching a new session and landing on its tab. An agent
 * launches with the model and effort the home composer remembered for it,
 * shown under its name so the row says what it starts.
 */
export function NewSessionSheet() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const theme = useTheme();
	const queryClient = useQueryClient();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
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
	const queueChatLaunch = usePendingChatLaunchStore((state) => state.queue);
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

	// The launching row shows a spinner; every row locks until the launch
	// resolves so a double-tap can't start two sessions.
	const [launchingKey, setLaunchingKey] = useState<string | null>(null);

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

	const unreachable = t({
		message: "Could not reach this workspace's machine",
	});

	const launch = async (preset: (typeof presets)[number] | null) => {
		if (!id || launchingKey !== null) return;
		setLaunchingKey(preset?.presetId ?? "shell");
		const chat = await acpChatAtLaunch(
			queryClient.getQueryData<{ experimentalChat: boolean }>(
				USER_SETTINGS_QUERY_KEY,
			),
			resolveAcpChatEnabled,
		);
		const chatHarness = chat
			? acpHarnessForPreset(preset?.presetId)
			: undefined;
		try {
			const client = hostUrl ? getHostServiceClientByUrl(hostUrl) : null;
			const boxUrl = () =>
				cloud
					? (sandboxHostUrlFor(cloud.id) ?? undefined)
					: (hostUrl ?? undefined);
			let terminalId: string;
			let fresh = "";
			if (preset === null) {
				if (!client) throw new Error(unreachable);
				const created = await client.terminal.createSession.mutate({
					workspaceId: id,
				});
				terminalId = created.terminalId;
			} else if (chatHarness) {
				const { model, effort } = launchFor(preset);
				const commandId = randomUUID();
				const workspaceId = id;
				const launchId = randomUUID();
				terminalId = launchId;
				void startChat(launchId, () => {
					const url = boxUrl();
					if (!url) return Promise.reject(new Error(unreachable));
					return getChatTransport(url)
						.createSession({
							commandId,
							workspaceId,
							harness: chatHarness,
							agentConfigId: preset.id,
							modelId: model?.id,
							terminalId: launchId,
						})
						.then((created) => created.sessionId);
				}).then(
					(sessionId) => {
						usePendingPromptsStore.getState().move(launchId, sessionId);
						queueChatLaunch(sessionId, {
							content: [],
							modelLabel: model?.label ?? null,
							effortLabel: effort?.label ?? null,
						});
						const url = boxUrl();
						if (url) {
							openDesktopChatTab(
								getHostServiceClientByUrl(url),
								workspaceId,
								sessionId,
							);
						}
					},
					() => {
						const prompts = usePendingPromptsStore.getState();
						const creates = usePendingCloudCreatesStore.getState();
						const draft = draftAfterFailedStart(
							prompts.bySession[launchId] ?? [],
							creates.byId[workspaceId]?.draft ?? null,
						);
						prompts.clear(launchId);
						if (draft) creates.put(workspaceId, { draft });
					},
				);
				fresh = `&fresh=${terminalId}`;
			} else {
				if (!client) throw new Error(unreachable);
				const { model, effort } = launchFor(preset);
				const result = await client.agents.run.mutate({
					workspaceId: id,
					agent: preset.presetId,
					prompt: "",
					model: model?.id,
					effort: effort?.id,
				});
				if (result.kind !== "terminal") {
					throw new Error(`${result.label} did not start a terminal session`);
				}
				terminalId = result.sessionId;
			}
			if (host) {
				void queryClient.invalidateQueries({
					queryKey: getHostTerminalsQueryKey(host.machineId),
				});
			}
			router.dismissTo(
				`/(authenticated)/workspace/${id}?tab=${terminalId}${fresh}`,
			);
		} catch (error) {
			setLaunchingKey(null);
			Alert.alert(
				t({
					message: "Could not start session",
				}),
				errorCopy(error),
			);
		}
	};

	const resume = async (chat: (typeof endedChats)[number]) => {
		if (!workspace || !hostUrl || !chat.harnessSessionId) return;
		if (launchingKey !== null) return;
		setLaunchingKey(chat.sessionId);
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
			setLaunchingKey(null);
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
