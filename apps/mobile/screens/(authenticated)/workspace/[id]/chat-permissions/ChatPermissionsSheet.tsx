import { useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderToolbar } from "@/lib/navigation";
import { ModeRow } from "@/screens/(authenticated)/components/ModeRow";
import { modeMenuOptions } from "@/screens/(authenticated)/utils/modeMenuOptions";
import { useActiveChat } from "../stores/activeChatStore";

/** The open chat's permission mode. A pick changes this chat only. */
export function ChatPermissionsSheet() {
	const { t, i18n } = useLingui();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { session } = useLocalSearchParams<{ session?: string }>();
	const { modes, currentModeId, selectMode } = useActiveChat(session);

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 8 }}
		>
			<Stack.Screen options={{ title: t({ message: "Permissions" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{modeMenuOptions(modes, (message) => i18n._(message)).map((mode) => (
				<ModeRow
					key={mode.id}
					mode={mode}
					isSelected={mode.id === currentModeId}
					onPress={() => {
						if (mode.id !== currentModeId) selectMode(mode.id);
						router.back();
					}}
					phLabel="chat-permissions-row"
				/>
			))}
		</ScrollView>
	);
}
