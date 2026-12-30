import Ionicons from "@expo/vector-icons/Ionicons";
import { Trans, useLingui } from "@lingui/react/macro";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import {
	Stack,
	useLocalSearchParams,
	useNavigation,
	useRouter,
} from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, FlatList, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { useSession } from "@/lib/auth/client";
import { getChatTransport } from "@/lib/chat";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { HeaderToolbar } from "@/lib/navigation";
import { getHostTerminalsQueryKey } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { userSettingsQuery } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { HostReadState } from "../../../components/HostReadState";
import { useWorkspaceHostUrl } from "../../../hooks/useWorkspaceHostUrl";
import { openDesktopChatTab } from "../../../utils/openDesktopChatTab";
import { resumeChat } from "../../../utils/resumeChat";
import { ChatHistoryRow } from "./components/ChatHistoryRow";
import { chatHistoryQueryKey, useChatHistory } from "./hooks/useChatHistory";
import { type HistoryEntry, searchHistory } from "./utils/historyEntries";

/** The workspace's past chats, searchable, with each agent's own history among them. */
export function ResumeChatList() {
	const { t } = useLingui();
	const { id } = useLocalSearchParams<{ id: string }>();
	const router = useRouter();
	const navigation = useNavigation();
	const theme = useTheme();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const { host, cloud } = useWorkspaceHost(id);
	const { hostUrl, isResolving, retryHost } = useWorkspaceHostUrl(id);
	const transport = hostUrl ? getChatTransport(hostUrl) : null;
	const agentsQuery = useHostAgentConfigs({
		machineId: host?.machineId ?? cloud?.id ?? null,
		hostUrl,
	});
	const history = useChatHistory({
		hostUrl,
		workspaceId: id,
		transport,
		agentsQuery,
		settingsQuery: useQuery(userSettingsQuery(session?.user.id)),
	});
	const [query, setQuery] = useState("");
	const busy = useRef(false);
	const [resumingKey, setResumingKey] = useState<string | null>(null);

	const chats = searchHistory(history.entries, query);
	const failedAgents = history.failedAgents.join(", ");

	const resume = async (chat: HistoryEntry) => {
		if (!transport || !hostUrl || busy.current) return;
		busy.current = true;
		setResumingKey(chat.key);
		try {
			const sessionId = await resumeChat({
				transport,
				workspaceId: id,
				chat,
				commandId: randomUUID(),
			});
			openDesktopChatTab(getHostServiceClientByUrl(hostUrl), id, sessionId);
			void queryClient.invalidateQueries({
				queryKey: chatHistoryQueryKey(hostUrl, id),
			});
			if (host) {
				void queryClient.invalidateQueries({
					queryKey: getHostTerminalsQueryKey(host.machineId),
				});
			}
			if (navigation.isFocused())
				router.dismissTo(`/(authenticated)/workspace/${id}?tab=${sessionId}`);
		} catch (error) {
			busy.current = false;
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
								className="h-auto min-h-10 rounded-full pl-9 leading-normal sm:h-auto"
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
						{!transport ? (
							<HostReadState
								message={t({
									message: "Could not reach this workspace's machine",
								})}
								onRetry={retryHost}
								status={isResolving ? "pending" : "failed"}
							/>
						) : history.isLoading ? (
							<ActivityIndicator size="small" />
						) : chats.length === 0 &&
							(history.entries.length > 0 || !history.isError) ? (
							<Text className="text-muted-foreground text-sm">
								<Trans>No chats found</Trans>
							</Text>
						) : null}
						{history.hasMore && !history.isLoading ? (
							<Button
								className="h-auto min-h-9 sm:h-auto"
								onPress={history.loadMore}
								size="sm"
								variant="secondary"
							>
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
								<Button
									className="h-auto min-h-9 sm:h-auto"
									onPress={history.retry}
									size="sm"
									variant="ghost"
								>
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
