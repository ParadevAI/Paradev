import { useLingui } from "@lingui/react/macro";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Fragment } from "react";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderToolbar } from "@/lib/navigation";
import { OptionRow } from "@/screens/(authenticated)/components/OptionRow";
import { SectionLabel } from "@/screens/(authenticated)/components/SectionLabel";
import { useActiveChat } from "../stores/activeChatStore";

/** The open chat's model and effort. A pick changes this chat only. */
export function ChatSettingsSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { session } = useLocalSearchParams<{ session?: string }>();
	const { configOptions, selectConfigOption } = useActiveChat(session);
	const settings = configOptions.filter(
		(option) => option.category !== "mode" && option.options.length > 0,
	);

	return (
		<ScrollView
			className="bg-background flex-1 px-6"
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 8 }}
		>
			<Stack.Screen options={{ title: t({ message: "Model" }) }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{settings.map((option) => (
				<Fragment key={option.id}>
					<SectionLabel label={option.label} />
					{option.options.map((entry) => (
						<OptionRow
							key={entry.id}
							isSelected={entry.id === option.currentValue}
							label={entry.label}
							onPress={() => {
								if (entry.id !== option.currentValue)
									selectConfigOption(option.id, entry.id);
							}}
							phLabel="chat-settings-row"
						/>
					))}
				</Fragment>
			))}
		</ScrollView>
	);
}
