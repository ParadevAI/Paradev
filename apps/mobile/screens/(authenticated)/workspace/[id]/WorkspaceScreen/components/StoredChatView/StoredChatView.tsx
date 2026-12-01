import { useLingui } from "@lingui/react/macro";
import { approvalAsker, type SessionSnapshot } from "@superset/chat/core";
import { ItemBodiesProvider } from "@superset/chat/react";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback } from "react";
import { View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { Text } from "@/components/ui/text";
import { useColumnInset } from "@/lib/layout";
import { ChatRowView } from "../../../components/ChatRowView";
import {
	type TextRow,
	useChatTranscript,
} from "../../../hooks/useChatTranscript";
import { useTapHandlers } from "../../../hooks/useTapHandlers";

const BANNER_SPACE = 36;
const NO_OUTBOX: never[] = [];
const ignore = () => {};
const answerLater = () => Promise.resolve();

export function StoredChatView({
	sessionId,
	workspaceId,
	hostUrl,
	snapshot,
	banner,
	onTap,
}: {
	sessionId: string;
	workspaceId: string;
	hostUrl: string;
	snapshot: SessionSnapshot;
	banner: string | null;
	onTap?: () => void;
}) {
	const { t } = useLingui();
	const headerHeight = useHeaderHeight();
	const columnInset = useColumnInset(16);
	const tapHandlers = useTapHandlers(onTap);
	const { textRows, positions, replyEnds, openActivity } = useChatTranscript(
		snapshot,
		NO_OUTBOX,
		workspaceId,
	);
	const harness = snapshot.session?.harness;

	const renderRow = useCallback(
		({ item: { row, text }, index }: { item: TextRow; index: number }) => {
			const position = positions[index] ?? "single";
			const parent =
				row.kind === "item"
					? approvalAsker(snapshot.items, row.item)
					: undefined;
			const endsGroup = position === "single" || position === "last";
			return (
				<View className={endsGroup ? "pb-5" : "pb-2.5"}>
					<ChatRowView
						asker={
							parent ? parent.title || t({ message: "Subagent" }) : undefined
						}
						sessionId={sessionId}
						harness={harness}
						hostUrl={hostUrl}
						onDiscardPrompt={ignore}
						onLongPressMessage={ignore}
						onOpenActivity={openActivity}
						onRespond={answerLater}
						onRetryPrompt={ignore}
						isLastReply={replyEnds.has(row.key)}
						row={row}
						text={text}
					/>
				</View>
			);
		},
		[
			sessionId,
			harness,
			hostUrl,
			snapshot,
			positions,
			replyEnds,
			openActivity,
			t,
		],
	);

	return (
		<View className="flex-1">
			{banner ? (
				<View
					className="bg-secondary absolute z-10 self-center rounded-full px-3.5 py-1.5"
					style={{ top: headerHeight + 8 }}
				>
					<Text className="text-foreground text-xs font-medium">{banner}</Text>
				</View>
			) : null}
			<ItemBodiesProvider requestItemBodies={ignore}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16 + (banner ? BANNER_SPACE : 0),
							paddingHorizontal: columnInset,
						}}
						data={textRows}
						keyExtractor={({ row }) => row.key}
						ListFooterComponent={<View className="h-4" />}
						keyboardDismissMode="interactive"
						renderItem={renderRow}
					/>
				</View>
			</ItemBodiesProvider>
		</View>
	);
}
