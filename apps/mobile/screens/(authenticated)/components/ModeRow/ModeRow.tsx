import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import type { ModeMenuOption } from "@/screens/(authenticated)/utils/modeMenuOptions";

const UNRESTRICTED_TINT = "#e07850";

/** One permission mode in a list: its icon, name and what it does. */
export function ModeRow({
	mode,
	isSelected,
	onPress,
	phLabel,
}: {
	mode: ModeMenuOption;
	isSelected: boolean;
	onPress: () => void;
	phLabel: string;
}) {
	const theme = useTheme();
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityState={{ selected: isSelected }}
			className="flex-row items-start gap-3.5 py-3 active:opacity-60"
			ph-label={phLabel}
		>
			<View className="h-5 w-5 items-center justify-center">
				<Ionicons
					name={mode.icon}
					size={18}
					color={mode.unrestricted ? UNRESTRICTED_TINT : theme.foreground}
				/>
			</View>
			<View className="flex-1 gap-0.5">
				<Text
					className="text-sm font-medium"
					style={{ color: theme.foreground }}
				>
					{mode.label}
				</Text>
				{mode.description ? (
					<Text className="text-sm" style={{ color: theme.mutedForeground }}>
						{mode.description}
					</Text>
				) : null}
			</View>
			<View className="h-5 w-5 items-center justify-center">
				{isSelected ? (
					<Ionicons name="checkmark" size={18} color={theme.foreground} />
				) : null}
			</View>
		</Pressable>
	);
}
