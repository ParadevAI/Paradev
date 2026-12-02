import { useLingui } from "@lingui/react/macro";
import type { SessionConfigOption } from "@superset/chat/protocol";
import { DEFAULT_ALIAS_MODEL_ID } from "@superset/shared/agent-models";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { HeaderToolbar } from "@/lib/navigation";
import { OptionRow } from "@/screens/(authenticated)/components/OptionRow";
import { SectionLabel } from "@/screens/(authenticated)/components/SectionLabel";
import { useActiveChat } from "../stores/activeChatStore";
import { splitChatConfig } from "../utils/chatConfig";

export function ChatOptionsSheet() {
	const { t } = useLingui();
	const router = useRouter();
	const theme = useTheme();
	const insets = useSafeAreaInsets();
	const { session } = useLocalSearchParams<{ session?: string }>();
	const { configOptions, setConfigOption } = useActiveChat(session);
	const { model, effort, fast, others } = splitChatConfig(configOptions);

	const pick = (option: SessionConfigOption, value: string) => {
		if (value !== option.currentValue) setConfigOption(option.id, value);
	};

	const rows = (option: SessionConfigOption, phLabel: string) =>
		option.options.map((entry) => (
			<OptionRow
				key={entry.id}
				label={entry.label}
				detail={
					entry.id === DEFAULT_ALIAS_MODEL_ID ? entry.description : undefined
				}
				isSelected={entry.id === option.currentValue}
				onPress={() => pick(option, entry.id)}
				phLabel={phLabel}
			/>
		));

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
			{model ? (
				<>
					<SectionLabel label={model.label} />
					{rows(model, "chat-options-model-row")}
				</>
			) : null}
			{effort ? (
				<>
					<SectionLabel label={t({ message: "Effort" })} />
					{rows(effort, "chat-options-effort-row")}
				</>
			) : null}
			{fast ? (
				<View className="flex-row items-center gap-2.5 py-2.5">
					<Text
						className="flex-1 text-sm font-medium"
						style={{ color: theme.foreground }}
					>
						{t({ message: "Fast" })}
					</Text>
					<Switch
						accessibilityLabel={fast.label}
						onValueChange={(on) => pick(fast, on ? "on" : "off")}
						value={fast.currentValue === "on"}
					/>
				</View>
			) : null}
			{others.map((option) => (
				<View key={option.id}>
					<SectionLabel label={option.label} />
					{rows(option, "chat-options-setting-row")}
				</View>
			))}
		</ScrollView>
	);
}
