import { useLingui } from "@lingui/react/macro";
import { formatRelativeTime } from "@superset/i18n/format";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { AgentMark } from "@/screens/(authenticated)/(home)/new-session/agent";
import type { HistoryEntry } from "../../utils/historyEntries";

export function ChatHistoryRow({
	entry,
	resuming,
	onPress,
}: {
	entry: HistoryEntry;
	resuming: boolean;
	onPress: () => void;
}) {
	const { t } = useLingui();
	const theme = useTheme();
	return (
		<Pressable
			accessibilityRole="button"
			className="border-border web:hover:opacity-80 flex-row items-center gap-3 border-b py-3 active:opacity-60"
			onPress={onPress}
			ph-label="chat-history-row"
		>
			<View className="w-7 items-center">
				<AgentMark
					agentId={entry.agentIconId}
					color={theme.mutedForeground}
					size={19}
				/>
			</View>
			<View className="min-w-0 flex-1">
				<Text className="text-base" numberOfLines={2}>
					{entry.title ?? t({ message: "Untitled chat" })}
				</Text>
				<Text className="text-muted-foreground text-sm" numberOfLines={1}>
					{entry.updatedAt > 0
						? `${entry.agentLabel} · ${formatRelativeTime(entry.updatedAt)}`
						: entry.agentLabel}
				</Text>
			</View>
			{resuming ? <ActivityIndicator size="small" /> : null}
		</Pressable>
	);
}
