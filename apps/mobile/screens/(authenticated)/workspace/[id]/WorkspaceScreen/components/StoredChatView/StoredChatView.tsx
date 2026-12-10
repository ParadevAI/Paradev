import { useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { ItemBodiesProvider } from "@superset/chat/react";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { useColumnInset } from "@/lib/layout";
import { ChatEmptyState } from "../../../components/ChatEmptyState";
import { ChatLoadState } from "../../../components/ChatLoadState";
import { ChatTranscriptRow } from "../../../components/ChatTranscriptRow";
import {
	type TextRow,
	useChatTranscript,
} from "../../../hooks/useChatTranscript";
import { useTapHandlers } from "../../../hooks/useTapHandlers";
import { pendingOutbox } from "../../../utils/pendingOutbox";
import { ChatNotice } from "./components/ChatNotice";
import { ConnectionPill } from "./components/ConnectionPill";
import { useCountdown } from "./hooks/useCountdown";

const PILL_SPACE = 46;
const WAKE_UP_ESTIMATE_SECONDS = 30;
const ignore = () => {};

export function StoredChatView({
	workspaceId,
	hostUrl,
	snapshot,
	pendingPrompts,
	status,
	history,
	loading,
	notice,
	onRetry,
	onRetryHistory,
	onTap,
	onRefresh,
	refreshing,
	empty = false,
}: {
	workspaceId: string;
	hostUrl?: string;
	snapshot: SessionSnapshot;
	pendingPrompts: UserContent[][];
	status: "waking" | "reconnecting" | null;
	history: "loaded" | "failed" | "retrying";
	loading: boolean;
	notice?: {
		message: string;
		action?: string;
		retrying?: boolean;
		onRetry?: () => void;
	};
	onRetry?: () => void;
	onRetryHistory: () => void;
	onTap?: () => void;
	onRefresh?: () => void;
	refreshing?: boolean;
	empty?: boolean;
}) {
	const { t } = useLingui();
	const headerHeight = useHeaderHeight();
	const columnInset = useColumnInset(16);
	const tapHandlers = useTapHandlers(onTap);
	const outbox = useMemo(() => pendingOutbox(pendingPrompts), [pendingPrompts]);
	const { textRows, positions, replyEnds, openActivity } = useChatTranscript(
		snapshot,
		outbox,
		workspaceId,
	);
	const harness = snapshot.session?.harness;
	const secondsLeft = useCountdown(WAKE_UP_ESTIMATE_SECONDS);
	const pill =
		status === "waking"
			? {
					label:
						secondsLeft > 0
							? t({ message: "Waking up workspace" })
							: t({ message: "Still waking up…" }),
					detail: t({
						message:
							"This cloud workspace is waking up, which can take up to 30 seconds after it has been idle.",
					}),
					trailing: secondsLeft > 0 ? t({ message: `~${secondsLeft}s` }) : null,
				}
			: status === "reconnecting"
				? {
						label: t({ message: "Reconnecting…" }),
						detail: undefined,
						trailing: null,
					}
				: null;

	const renderRow = useCallback(
		({ item: { row, text }, index }: { item: TextRow; index: number }) => (
			<ChatTranscriptRow
				harness={harness}
				hostUrl={hostUrl}
				isLastReply={replyEnds.has(row.key)}
				items={snapshot.items}
				onDiscardPrompt={ignore}
				onOpenActivity={openActivity}
				onRetryPrompt={ignore}
				position={positions[index] ?? "single"}
				row={row}
				text={text}
			/>
		),
		[harness, hostUrl, snapshot, positions, replyEnds, openActivity],
	);

	return (
		<View className="flex-1">
			{pill ? (
				<ConnectionPill
					detail={pill.detail}
					label={pill.label}
					onRetry={onRetry}
					top={headerHeight + 8}
					trailing={pill.trailing}
				/>
			) : null}
			<ItemBodiesProvider requestItemBodies={ignore}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16 + (pill ? PILL_SPACE : 0),
							paddingHorizontal: columnInset,
						}}
						data={textRows}
						keyExtractor={({ row }) => row.key}
						ListHeaderComponent={
							history === "loaded" ? null : (
								<ChatNotice
									action={t({
										message: "Couldn't load earlier messages. Retry",
									})}
									onRetry={onRetryHistory}
									retrying={history === "retrying"}
								/>
							)
						}
						ListFooterComponent={
							notice ? <ChatNotice {...notice} /> : <View className="h-4" />
						}
						keyboardDismissMode="interactive"
						onRefresh={onRefresh}
						progressViewOffset={headerHeight}
						refreshing={refreshing}
						renderItem={renderRow}
					/>
				</View>
			</ItemBodiesProvider>
			<ChatLoadState empty={textRows.length === 0} loading={loading} />
			{empty && textRows.length === 0 ? <ChatEmptyState /> : null}
		</View>
	);
}
