import { Image } from "expo-image";
import { ChevronDown } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ComposerMenuOption } from "../../Composer.types";
import { COMPOSER_COLORS } from "../../constants";

export function ComposerMenuButton({
	option,
	plain = false,
	onPress,
}: {
	option: ComposerMenuOption;
	/** No fill: a header chip, which sits on the card itself. */
	plain?: boolean;
	onPress?: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			style={({ pressed }) => [
				styles.button,
				plain && styles.plain,
				pressed && styles.pressed,
			]}
		>
			{option.iconUri ? (
				<Image source={{ uri: option.iconUri }} style={styles.icon} />
			) : option.avatar ? (
				<View style={[styles.icon, styles.avatar]}>
					<Text style={styles.avatarLetter}>
						{option.label.charAt(0).toUpperCase()}
					</Text>
				</View>
			) : null}
			<Text
				numberOfLines={1}
				style={[styles.label, option.muted && styles.labelMuted]}
			>
				{option.label}
			</Text>
			<ChevronDown color={COMPOSER_COLORS.muted} size={14} />
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		maxWidth: 200,
		paddingHorizontal: 10,
		height: 32,
		borderRadius: 16,
		backgroundColor: COMPOSER_COLORS.control,
	},
	plain: { backgroundColor: "transparent", paddingHorizontal: 6 },
	pressed: { opacity: 0.5 },
	icon: { width: 16, height: 16, borderRadius: 4 },
	avatar: {
		backgroundColor: COMPOSER_COLORS.border,
		alignItems: "center",
		justifyContent: "center",
	},
	avatarLetter: {
		color: COMPOSER_COLORS.foreground,
		fontSize: 10,
		fontWeight: "600",
	},
	label: { flexShrink: 1, color: COMPOSER_COLORS.foreground, fontSize: 14 },
	labelMuted: { color: COMPOSER_COLORS.muted },
});
