import { X } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ComposerEdit } from "../../Composer.types";
import { COMPOSER_COLORS, COMPOSER_METRICS } from "../../constants";

/** The keyboard and the field need the room that larger text would take. */
const MAX_FONT_SCALE = 1.6;

/** Says that the composer holds a sent message, and leaves it. */
export function ComposerEditBar({
	edit,
	disabled = false,
	onCancel,
}: {
	edit: Pick<ComposerEdit, "title" | "note" | "cancelLabel">;
	disabled?: boolean;
	onCancel?: () => void;
}) {
	return (
		<View style={styles.bar}>
			<View accessible style={styles.text}>
				<Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.title}>
					{edit.title}
				</Text>
				<Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.note}>
					{edit.note}
				</Text>
			</View>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={edit.cancelLabel}
				disabled={disabled}
				hitSlop={4}
				onPress={onCancel}
				className="web:hover:opacity-80"
				style={({ pressed }) => [
					styles.cancel,
					(pressed || disabled) && styles.pressed,
				]}
			>
				<X color={COMPOSER_COLORS.foreground} size={18} />
			</Pressable>
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		flexDirection: "row",
		alignItems: "flex-start",
		gap: COMPOSER_METRICS.gap,
		paddingTop: 6,
		paddingLeft: COMPOSER_METRICS.edgeInset + 4,
		paddingRight: 6,
	},
	text: { flex: 1, gap: 2 },
	title: { color: COMPOSER_COLORS.foreground, fontSize: 15, fontWeight: "600" },
	note: { color: COMPOSER_COLORS.muted, fontSize: 13 },
	cancel: {
		width: COMPOSER_METRICS.controlSize,
		height: COMPOSER_METRICS.controlSize,
		borderRadius: COMPOSER_METRICS.controlSize / 2,
		backgroundColor: COMPOSER_COLORS.control,
		alignItems: "center",
		justifyContent: "center",
	},
	pressed: { opacity: 0.5 },
});
