import { useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Alert, ScrollView } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { useActiveChat } from "../stores/activeChatStore";
import { QueuedPrompts } from "./components/QueuedPrompts";
import { useQueueEdits } from "./hooks/useQueueEdits";

export function QueuedSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const { id, session } = useLocalSearchParams<{
		id: string;
		session?: string;
	}>();
	const {
		queued,
		queuePaused,
		queuePausedByShutdown,
		queuePausedByRecovery,
		queuePausedByLimit,
		queueControls,
		steerQueued,
		removeQueued,
		resumeQueue,
	} = useActiveChat(session);

	const { update, clear } = useQueueEdits({
		workspaceId: id ?? null,
		sessionId: session ?? null,
	});

	const confirmClear = () =>
		Alert.alert(
			t({ message: "Clear queued messages?" }),
			t({ message: "The agent will not get them." }),
			[
				{ text: t({ message: "Cancel" }), style: "cancel" },
				{
					text: t({ message: "Clear all" }),
					style: "destructive",
					onPress: () => void clear(queued),
				},
			],
		);

	useEffect(() => {
		if (queued.length === 0 && router.canGoBack()) router.back();
	}, [queued.length, router]);

	return (
		<>
			<Stack.Screen options={{ title: t({ message: "Queued messages" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				automaticallyAdjustKeyboardInsets
				className="bg-background flex-1"
				contentContainerClassName="px-4 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
				keyboardShouldPersistTaps="handled"
			>
				<QueuedPrompts
					actionable={queueControls}
					onClear={confirmClear}
					onRemove={removeQueued}
					onResume={resumeQueue}
					onSteer={(itemId) => {
						steerQueued(itemId);
						router.back();
					}}
					onUpdate={update}
					paused={queuePaused}
					pausedByShutdown={queuePausedByShutdown}
					pausedByRecovery={queuePausedByRecovery}
					pausedByLimit={queuePausedByLimit}
					prompts={queued}
				/>
			</ScrollView>
		</>
	);
}
