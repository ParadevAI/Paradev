import { useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { ItemBodiesProvider } from "@superset/chat/react";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { Text } from "@/components/ui/text";
import { useColumnInset } from "@/lib/layout";
import { ChatEmptyState } from "../../../components/ChatEmptyState";
import { ChatLoadState } from "../../../components/ChatLoadState";
import { ChatTranscriptRow } from "../../../components/ChatTranscriptRow";
import { RowsBeforeLayout } from "../../../components/RowsBeforeLayout";
import {
	type TextRow,
	useChatTranscript,
} from "../../../hooks/useChatTranscript";
import { useTapHandlers } from "../../../hooks/useTapHandlers";
import { pendingOutbox } from "../../../utils/pendingOutbox";
import { ChatNotice } from "./components/ChatNotice";
import { NoticeFooter } from "./components/NoticeFooter";

const ignore = () => {};

export function StoredChatView({
	workspaceId,
	hostUrl,
	snapshot,
	pendingPrompts,
	history,
	truncated = false,
	loading,
	notice,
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
	history: "loaded" | "failed" | "retrying";
	truncated?: boolean;
	loading: boolean;
	notice?: {
		message: string;
		action?: string;
		retrying?: boolean;
		onRetry?: () => void;
		secondaryAction?: string;
		onSecondary?: () => void;
		detail?: string;
	};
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
	const listKey = textRows.length === 0 ? "empty" : "rows";
	const [drawnKey, setDrawnKey] = useState<string | null>(null);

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
			<ItemBodiesProvider requestItemBodies={ignore}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16,
							paddingHorizontal: columnInset,
						}}
						data={textRows}
						key={listKey}
						keyExtractor={({ row }) => row.key}
						ListHeaderComponent={
							history === "loaded" ? (
								truncated ? (
									<Text className="text-muted-foreground px-4 pb-3 text-center text-xs">
										{t({
											message:
												"This chat is long, so only its latest part is shown. All of it opens once the workspace starts.",
										})}
									</Text>
								) : null
							) : (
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
							notice ? (
								<NoticeFooter>
									<ChatNotice {...notice} />
								</NoticeFooter>
							) : (
								<View className="h-4" />
							)
						}
						keyboardDismissMode="interactive"
						onLoad={() => setDrawnKey(listKey)}
						onRefresh={onRefresh}
						progressViewOffset={headerHeight}
						refreshing={refreshing}
						renderItem={renderRow}
					/>
					{drawnKey !== listKey && textRows.length > 0 ? (
						<RowsBeforeLayout
							paddingBottom={16}
							paddingHorizontal={columnInset}
							paddingTop={headerHeight + 16}
							renderRow={renderRow}
							rows={textRows}
						/>
					) : null}
				</View>
			</ItemBodiesProvider>
			<ChatLoadState empty={textRows.length === 0} loading={loading} />
			{empty && textRows.length === 0 ? <ChatEmptyState /> : null}
		</View>
	);
}
