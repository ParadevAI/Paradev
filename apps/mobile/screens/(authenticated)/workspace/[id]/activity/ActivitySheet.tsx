import { useLingui } from "@lingui/react/macro";
import { ItemBodiesProvider } from "@superset/chat/react";
import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { ScrollView, View } from "react-native";
import { Text } from "@/components/ui/text";
import { HeaderToolbar } from "@/lib/navigation";
import { ChatNotice } from "../components/ChatNotice";
import { ChatRowView } from "../components/ChatRowView";
import { useChatActivityStore } from "../stores/chatActivityStore";

const noop = () => {};
const respondNoop = async () => {};

export function ActivitySheet() {
	const { t } = useLingui();
	const router = useRouter();
	const rows = useChatActivityStore((state) => state.rows);
	const texts = useChatActivityStore((state) => state.texts);
	const bodies = useChatActivityStore((state) => state.bodies);
	useEffect(() => () => useChatActivityStore.getState().close(), []);

	return (
		<>
			<Stack.Screen options={{ title: t({ message: "Activity" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<ScrollView
				className="bg-background flex-1"
				contentContainerClassName="gap-3 px-4 pb-10 pt-2"
				contentInsetAdjustmentBehavior="automatic"
			>
				{bodies?.status === "failed" ? (
					<ChatNotice
						action={t({ message: "Couldn't load some step details. Retry" })}
						onRetry={bodies.retry}
					/>
				) : bodies?.status === "missing" ? (
					<Text className="text-muted-foreground text-center text-xs">
						{t({ message: "Details of some steps aren't available." })}
					</Text>
				) : null}
				<ItemBodiesProvider requestItemBodies={bodies?.request ?? noop}>
					{rows.map((row) => (
						<View key={row.key}>
							<ChatRowView
								harness={undefined}
								onDiscardPrompt={noop}
								onLongPressMessage={noop}
								onOpenActivity={noop}
								onRespond={respondNoop}
								onRetryPrompt={noop}
								isLastReply={false}
								row={row}
								text={row.kind === "item" ? (texts[row.item.id] ?? "") : ""}
							/>
						</View>
					))}
				</ItemBodiesProvider>
			</ScrollView>
		</>
	);
}
