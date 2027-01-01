import { CloudCog } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import type {
	ComposerCloudSettings,
	ComposerMenuOption,
} from "../../Composer.types";
import { COMPOSER_COLORS, COMPOSER_METRICS } from "../../constants";
import { ComposerMenuButton } from "../ComposerMenuButton";

const TOUCH_TARGET = 44;

/** Where a session starts. The cloud settings stay at the end, whatever the chips need. */
export function ComposerHeaderRow({
	chips,
	cloudSettings,
	onChipPress,
	onCloudSettingsPress,
}: {
	chips: ComposerMenuOption[];
	cloudSettings?: ComposerCloudSettings;
	onChipPress: (id: string) => void;
	onCloudSettingsPress: () => void;
}) {
	return (
		<View style={styles.row}>
			<View style={styles.chips}>
				{chips.map((chip) => (
					<ComposerMenuButton
						key={chip.id}
						plain
						option={chip}
						onPress={() => onChipPress(chip.id)}
					/>
				))}
			</View>
			{cloudSettings ? (
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={cloudSettings.label}
					onPress={onCloudSettingsPress}
					style={({ pressed }) => [
						styles.settings,
						pressed && styles.settingsPressed,
					]}
				>
					<CloudCog color={COMPOSER_COLORS.muted} size={20} />
					{cloudSettings.changed ? <View style={styles.dot} /> : null}
				</Pressable>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		alignItems: "flex-start",
		paddingHorizontal: COMPOSER_METRICS.edgeInset - 2,
		paddingTop: 10,
	},
	chips: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
	settings: {
		width: TOUCH_TARGET,
		height: TOUCH_TARGET,
		marginVertical: -6,
		alignItems: "center",
		justifyContent: "center",
	},
	settingsPressed: { opacity: 0.5 },
	dot: {
		position: "absolute",
		top: 10,
		right: 9,
		width: 7,
		height: 7,
		borderRadius: 4,
		backgroundColor: COMPOSER_COLORS.foreground,
	},
});
