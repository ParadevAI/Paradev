import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";
import Animated, {
	FadeOut,
	LayoutAnimationConfig,
	ZoomIn,
} from "react-native-reanimated";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

/** One pick in an option list, drawn like the new-session agent rows. */
export function OptionRow({
	label,
	detail,
	isSelected,
	onPress,
	phLabel,
}: {
	label: string;
	detail?: string;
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
			className="flex-row items-center gap-2.5 py-2.5 active:opacity-60"
			ph-label={phLabel}
		>
			<View className="flex-1 flex-row items-baseline gap-2">
				<Text
					className="shrink text-sm font-medium"
					style={{ color: theme.foreground }}
				>
					{label}
				</Text>
				{detail ? (
					<Text
						className="flex-1 text-sm"
						numberOfLines={1}
						style={{ color: theme.mutedForeground }}
					>
						{detail}
					</Text>
				) : null}
			</View>
			<LayoutAnimationConfig skipEntering>
				{isSelected ? (
					<Animated.View
						entering={ZoomIn.duration(160)}
						exiting={FadeOut.duration(120)}
					>
						<Ionicons name="checkmark-circle" size={18} color={theme.primary} />
					</Animated.View>
				) : null}
			</LayoutAnimationConfig>
		</Pressable>
	);
}
