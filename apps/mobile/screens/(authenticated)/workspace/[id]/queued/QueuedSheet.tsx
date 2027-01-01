import { useLingui } from "@lingui/react/macro";
import type { UserMessage } from "@superset/chat/protocol";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, ScrollView } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { useActiveChat } from "../stores/activeChatStore";
import { QueuedPrompts } from "./components/QueuedPrompts";
import { useEditorInView } from "./hooks/useEditorInView";

export function QueuedSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const { session } = useLocalSearchParams<{ session?: string }>();
	const {
		queued,
		queuePaused,
		queuePausedByShutdown,
		queuePausedByRecovery,
		queuePausedByLimit,
		queueControls,
		steerQueued,
		removeQueued,
		updateQueued,
		clearQueued,
		resumeQueue,
	} = useActiveChat(session);

	const { scrollRef, onScroll, showEditor } = useEditorInView();
	const [editing, setEditing] = useState<UserMessage[]>([]);
	const leftWhileEdited = editing.filter(
		(edited) => !queued.some((prompt) => prompt.id === edited.id),
	);
	const prompts = [...leftWhileEdited, ...queued];

	const confirmClear = () =>
		Alert.alert(
			t({ message: "Clear queued messages?" }),
			t({ message: "The agent will not get them." }),
			[
				{ text: t({ message: "Cancel" }), style: "cancel" },
				{
					text: t({ message: "Clear all" }),
					style: "destructive",
					onPress: () => clearQueued(queued),
				},
			],
		);

	useEffect(() => {
		if (prompts.length === 0 && router.canGoBack()) router.back();
	}, [prompts.length, router]);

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
				onScroll={onScroll}
				ref={scrollRef}
				scrollToOverflowEnabled
			>
				<QueuedPrompts
					actionable={queueControls}
					onClear={queued.length > 0 ? confirmClear : undefined}
					onEditingChange={(prompt, isEditing) =>
						setEditing((current) => [
							...current.filter((edited) => edited.id !== prompt.id),
							...(isEditing ? [prompt] : []),
						])
					}
					onEditorLayout={showEditor}
					onRemove={removeQueued}
					onResume={resumeQueue}
					onSteer={(itemId) => {
						steerQueued(itemId);
						if (editing.length === 0) router.back();
					}}
					onUpdate={updateQueued}
					paused={queuePaused}
					pausedByShutdown={queuePausedByShutdown}
					pausedByRecovery={queuePausedByRecovery}
					pausedByLimit={queuePausedByLimit}
					prompts={prompts}
				/>
			</ScrollView>
		</>
	);
}
