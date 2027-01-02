import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";

export function copyMessage(text: string): void {
	void Clipboard.setStringAsync(text);
	void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}
