import { useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { ItemBodiesProvider } from "@superset/chat/react";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useEffect, useMemo } from "react";
import { View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { Text } from "@/components/ui/text";
import { useColumnInset } from "@/lib/layout";
import { ChatNotice } from "../../../components/ChatNotice";
import { ChatTranscriptRow } from "../../../components/ChatTranscriptRow";
import {
	useChatOpenReport,
	useRowsDrawn,
} from "../../../hooks/useChatOpenTelemetry";
import {
	useListTimingLog,
	useTranscriptCommitLog,
} from "../../../hooks/useChatTimingLog";
import {
	type TextRow,
	useChatTranscript,
} from "../../../hooks/useChatTranscript";
import { useTapHandlers } from "../../../hooks/useTapHandlers";
import {
	type ActivityBodies,
	useActivityBodies,
} from "../../../stores/chatActivityStore";
import { pendingOutbox } from "../../../utils/pendingOutbox";
import { useLoadOlderOnStart } from "./hooks/useLoadOlderOnStart";

const ignore = () => {};
const noOlder = async () => false;
const OLDER_PAGES_KEEP_POSITION = { data: true, size: true };

export function StoredChatView({
	workspaceId,
	hostUrl,
	snapshot,
	pendingPrompts,
	history,
	truncated = false,
	hasOlder = false,
	onLoadOlder = noOlder,
	bodies,
	notice,
	onRetryHistory,
	onTap,
	onRefresh,
	refreshing,
}: {
	workspaceId: string;
	hostUrl?: string;
	snapshot: SessionSnapshot;
	pendingPrompts: UserContent[][];
	history: "loaded" | "failed" | "retrying";
	truncated?: boolean;
	hasOlder?: boolean;
	onLoadOlder?: () => Promise<boolean>;
	/** Reads the tool bodies the stored pages leave out. */
	bodies?: ActivityBodies;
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
	useTranscriptCommitLog("stored", textRows.length);
	const onRowsDrawn = useRowsDrawn("stored", textRows.length);
	const logListTiming = useListTimingLog("stored");
	const items = snapshot.items.size;
	const reportOpen = useChatOpenReport();
	useEffect(() => {
		reportOpen({
			rowsSource: items > 0 ? "stored" : null,
			items,
			storedItems: items,
		});
	}, [reportOpen, items]);
	useActivityBodies(bodies);
	const olderPages = useLoadOlderOnStart({ hasOlder, onLoadOlder });
	const harness = snapshot.session?.harness;
	const listKey = textRows.length === 0 ? "empty" : "rows";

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
			<ItemBodiesProvider requestItemBodies={bodies?.request ?? ignore}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16,
							paddingHorizontal: columnInset,
						}}
						data={textRows}
						key={listKey}
						keyExtractor={({ row }) => row.key}
						onLoad={textRows.length > 0 ? onRowsDrawn : undefined}
						onTiming={textRows.length > 0 ? logListTiming : undefined}
						maintainVisibleContentPosition={OLDER_PAGES_KEEP_POSITION}
						onStartReached={olderPages.onStartReached}
						ListHeaderComponent={
							history === "loaded" ? (
								olderPages.failed ? (
									<ChatNotice
										action={t({
											message: "Couldn't load earlier messages. Retry",
										})}
										onRetry={olderPages.retry}
									/>
								) : olderPages.loading ? (
									<ChatNotice retrying />
								) : truncated ? (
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
						ListFooterComponent={<View className="h-4" />}
						keyboardDismissMode="interactive"
						onRefresh={onRefresh}
						progressViewOffset={headerHeight}
						refreshing={refreshing}
						renderItem={renderRow}
					/>
				</View>
			</ItemBodiesProvider>
			{notice ? <ChatNotice {...notice} /> : null}
		</View>
	);
}
