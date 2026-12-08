import { useLingui } from "@lingui/react/macro";
import type { SessionSnapshot } from "@superset/chat/core";
import type { UserContent } from "@superset/chat/protocol";
import { ItemBodiesProvider } from "@superset/chat/react";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useMemo } from "react";
import { View } from "react-native";
import { Conversation } from "@/components/ai-elements/conversation";
import { useColumnInset } from "@/lib/layout";
import { ChatTranscriptRow } from "../../../components/ChatTranscriptRow";
import {
	type TextRow,
	useChatTranscript,
} from "../../../hooks/useChatTranscript";
import { useTapHandlers } from "../../../hooks/useTapHandlers";
import { pendingOutbox } from "../../../utils/pendingOutbox";
import { ConnectionPill } from "./components/ConnectionPill";
import { HistoryFailedRow } from "./components/HistoryFailedRow";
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
	onRetry,
	onRetryHistory,
	onTap,
}: {
	workspaceId: string;
	hostUrl: string | undefined;
	snapshot: SessionSnapshot;
	pendingPrompts: UserContent[][];
	status: "starting" | "waking" | "connecting" | "reconnecting";
	history: "loaded" | "failed" | "retrying";
	onRetry: () => void;
	onRetryHistory: () => void;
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
		status === "starting"
			? {
					label: t({ message: "Starting cloud workspace" }),
					detail: undefined,
					trailing: null,
				}
			: status === "waking"
				? {
						label:
							secondsLeft > 0
								? t({ message: "Waking up workspace" })
								: t({ message: "Still waking up…" }),
						detail: t({
							message:
								"This cloud workspace is waking up, which can take up to 30 seconds after it has been idle.",
						}),
						trailing:
							secondsLeft > 0 ? t({ message: `~${secondsLeft}s` }) : null,
					}
				: {
						label:
							status === "connecting"
								? t({ message: "Connecting…" })
								: t({ message: "Reconnecting…" }),
						detail: undefined,
						trailing: null,
					};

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
			<ConnectionPill
				detail={pill.detail}
				label={pill.label}
				onRetry={status === "starting" ? undefined : onRetry}
				top={headerHeight + 8}
				trailing={pill.trailing}
			/>
			<ItemBodiesProvider requestItemBodies={ignore}>
				<View className="flex-1" {...tapHandlers}>
					<Conversation
						contentContainerStyle={{
							paddingTop: headerHeight + 16 + PILL_SPACE,
							paddingHorizontal: columnInset,
						}}
						data={textRows}
						keyExtractor={({ row }) => row.key}
						ListHeaderComponent={
							history === "loaded" ? null : (
								<HistoryFailedRow
									onRetry={onRetryHistory}
									retrying={history === "retrying"}
								/>
							)
						}
						ListFooterComponent={<View className="h-4" />}
						keyboardDismissMode="interactive"
						renderItem={renderRow}
					/>
				</View>
			</ItemBodiesProvider>
		</View>
	);
}
