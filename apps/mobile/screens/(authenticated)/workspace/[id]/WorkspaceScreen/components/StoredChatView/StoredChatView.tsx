import { useLingui } from "@lingui/react/macro";
import { approvalAsker, type SessionSnapshot } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { ItemBodiesProvider } from "@superset/chat/react";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { useColumnInset } from "@/lib/layout";
import { ChatRowView } from "../../../components/ChatRowView";
import {
	type TextRow,
	useChatTranscript,
} from "../../../hooks/useChatTranscript";
import { useTapHandlers } from "../../../hooks/useTapHandlers";
import { pendingOutbox } from "../../../utils/pendingOutbox";
import { ConnectionPill } from "./components/ConnectionPill";
import { useCountdown } from "./hooks/useCountdown";

const PILL_SPACE = 46;
const WAKE_UP_ESTIMATE_SECONDS = 30;
const ignore = () => {};
const answerLater = () => Promise.resolve();

export function StoredChatView({
	sessionId,
	workspaceId,
	hostUrl,
	snapshot,
	pendingPrompts,
	status,
	onRetry,
	onTap,
}: {
	sessionId: string;
	workspaceId: string;
	hostUrl: string | undefined;
	snapshot: SessionSnapshot;
	pendingPrompts: UserContent[][];
	status: "waking" | "reconnecting" | null;
	onRetry: () => void;
	onTap?: () => void;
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
						ListFooterComponent={<View className="h-4" />}
						keyboardDismissMode="interactive"
						renderItem={renderRow}
					/>
				</View>
			</ItemBodiesProvider>
		</View>
	);
}
