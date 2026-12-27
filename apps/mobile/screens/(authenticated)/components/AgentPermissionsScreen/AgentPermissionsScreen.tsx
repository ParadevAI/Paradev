import { useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderToolbar } from "@/lib/navigation";
import { ModeRow } from "@/screens/(authenticated)/components/ModeRow";
import { useStartMode } from "@/screens/(authenticated)/hooks/useStartMode";

/** The permission mode new chats with an agent start in. A pick sticks as that agent's remembered pick. */
export function AgentPermissionsScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { presetId } = useLocalSearchParams<{ presetId?: string }>();
	const { modes, mode, setMode } = useStartMode(presetId);

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 8 }}
		>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					icon="close"
					accessibilityLabel={t({ message: "Close" })}
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{modes.map((entry) => (
				<ModeRow
					key={entry.id}
					mode={entry}
					isSelected={entry.id === mode?.id}
					onPress={() => {
						setMode(entry.id);
						router.back();
					}}
					phLabel="new-session-mode-row"
				/>
			))}
		</ScrollView>
	);
}
