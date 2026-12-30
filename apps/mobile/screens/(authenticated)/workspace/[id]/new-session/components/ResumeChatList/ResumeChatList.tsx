import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, FlatList, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { openDesktopChatTab } from "../../../utils/openDesktopChatTab";
import { resumeChat } from "../../../utils/resumeChat";
import { ChatHistoryRow } from "./components/ChatHistoryRow";
import { useChatHistory } from "./hooks/useChatHistory";
import { type HistoryEntry, searchHistory } from "./utils/historyEntries";

/** The workspace's past chats, searchable, with each agent's own history among them. */
export function ResumeChatList() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const theme = useTheme();
	const queryClient = useQueryClient();
	const { workspace, host, cloud, isResolving } = useWorkspaceHost(id ?? null);
	const hostUrl = host
		? hostServiceUrl(host.organizationId, host.machineId)
		: null;
	const agentsQuery = useHostAgentConfigs({
		machineId: host?.machineId ?? cloud?.id ?? null,
		hostUrl,
	});
	const history = useChatHistory({
		hostUrl,
		workspaceId: workspace?.id ?? null,
		agents: agentsQuery.data,
	});
	const [query, setQuery] = useState("");
	const [resumingKey, setResumingKey] = useState<string | null>(null);

	const chats = searchHistory(history.entries, query);
	const reachable = !!hostUrl && !!workspace;
	const isLoading = reachable
		? history.isLoading || agentsQuery.isPending
		: isResolving;
	const failedAgents = history.failedAgents.join(", ");

	const resume = async (chat: HistoryEntry) => {
		if (!workspace || !hostUrl || resumingKey !== null) return;
		setResumingKey(chat.key);
		try {
			const transport = getChatTransport(hostUrl);
			const commandId = randomUUID();
			const sessionId = chat.sessionId
				? await resumeChat({
						transport,
						workspaceId: workspace.id,
						chat: { ...chat, sessionId: chat.sessionId },
						commandId,
					})
				: (
						await transport.createSession({
							commandId,
							workspaceId: workspace.id,
							harness: chat.harness,
							agentConfigId: chat.agentConfigId ?? undefined,
							resume: { harnessSessionId: chat.harnessSessionId },
						})
					).sessionId;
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
			setResumingKey(null);
			Alert.alert(
				t({ message: "Could not resume the chat" }),
				errorCopy(error),
			);
		}
	};

	return (
		<>
			<Stack.Screen options={{ title: t({ message: "Resume a chat" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<FlatList
				automaticallyAdjustKeyboardInsets
				className="bg-background flex-1"
				contentContainerClassName="px-5 pb-8"
				contentInsetAdjustmentBehavior="automatic"
				data={chats}
				extraData={resumingKey}
				keyboardDismissMode="on-drag"
				keyboardShouldPersistTaps="handled"
				keyExtractor={(chat) => chat.key}
				ListHeaderComponent={
					<View className="pb-1 pt-3">
						<View className="relative justify-center">
							<View className="absolute left-3 z-10">
								<Ionicons
									color={theme.mutedForeground}
									name="search"
									size={16}
								/>
							</View>
							<Input
								accessibilityLabel={t({ message: "Search chats..." })}
								autoCapitalize="none"
								autoCorrect={false}
								className="rounded-full pl-9"
								onChangeText={setQuery}
								placeholder={t({ message: "Search chats..." })}
								returnKeyType="search"
								value={query}
							/>
						</View>
					</View>
				}
				ListFooterComponent={
					<View className="items-center gap-3 pt-5">
						{isLoading ? (
							<ActivityIndicator size="small" />
						) : !reachable ? (
							<Text className="text-muted-foreground text-sm">
								<Trans>Could not reach this workspace's machine</Trans>
							</Text>
						) : chats.length === 0 &&
							(history.entries.length > 0 || !history.isError) ? (
							<Text className="text-muted-foreground text-sm">
								<Trans>No chats found</Trans>
							</Text>
						) : null}
						{history.hasMore && !isLoading ? (
							<Button onPress={history.loadMore} size="sm" variant="secondary">
								<Text>
									<Trans>Load more</Trans>
								</Text>
							</Button>
						) : null}
						{history.isError ? (
							<>
								<Text className="text-muted-foreground text-center text-sm">
									{failedAgents ? (
										<Trans>Could not load chats from {failedAgents}.</Trans>
									) : (
										<Trans>Some chat history could not be loaded.</Trans>
									)}
								</Text>
								<Button onPress={history.retry} size="sm" variant="ghost">
									<Text>
										<Trans>Try again</Trans>
									</Text>
								</Button>
							</>
						) : null}
					</View>
				}
				renderItem={({ item: chat }) => (
					<ChatHistoryRow
						entry={chat}
						onPress={() => void resume(chat)}
						resuming={resumingKey === chat.key}
					/>
				)}
			/>
		</>
	);
}
