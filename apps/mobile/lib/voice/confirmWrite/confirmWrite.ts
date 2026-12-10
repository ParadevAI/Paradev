import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import type { VoiceToolName } from "@superset/shared/voice";
import { Alert } from "react-native";
import { describeWrite } from "./describeWrite";

export function confirmWrite(
	name: VoiceToolName,
	args: unknown,
): Promise<boolean> {
	const { title, detail } = describeWrite(name, args);
	return new Promise((resolve) => {
		Alert.alert(
			i18n._(title),
			detail || undefined,
			[
				{
					text: i18n._(msg({ message: "Cancel" })),
					style: "cancel",
					onPress: () => resolve(false),
				},
				{
					text: i18n._(msg({ message: "Allow" })),
					onPress: () => resolve(true),
				},
			],
			{ cancelable: true, onDismiss: () => resolve(false) },
		);
	});
}
