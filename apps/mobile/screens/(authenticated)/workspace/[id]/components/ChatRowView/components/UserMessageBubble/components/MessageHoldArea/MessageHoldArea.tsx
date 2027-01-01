import { useLingui } from "@lingui/react/macro";
import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { showActionSheet } from "@/lib/action-sheet";
import { menuOnLongPress } from "../../utils/menuOnLongPress";

// The default of UILongPressGestureRecognizer.
const HOLD_MS = 500;

interface MessageAction {
	label: string;
	onPress: () => void;
}

/** A message that opens a menu of `actions` when held, where holding does that. */
export function MessageHoldArea({
	actions,
	className,
	children,
}: {
	actions: MessageAction[];
	className?: string;
	children: ReactNode;
}) {
	const { t } = useLingui();
	if (!menuOnLongPress || actions.length === 0)
		return <View className={className}>{children}</View>;
	return (
		<Pressable
			// One element would hide the links and files inside it from a screen reader.
			accessible={false}
			className={className}
			delayLongPress={HOLD_MS}
			onLongPress={() => {
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
				showActionSheet(
					{
						options: [
							...actions.map((action) => action.label),
							t({ message: "Cancel" }),
						],
						cancelButtonIndex: actions.length,
					},
					(index) => actions[index]?.onPress(),
				);
			}}
		>
			{children}
		</Pressable>
	);
}
