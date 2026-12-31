import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import {
	type MessageAction,
	useMessageMenu,
} from "../../../../hooks/useMessageMenu";
import { menuOnLongPress } from "../../utils/menuOnLongPress";

// The default of UILongPressGestureRecognizer.
const HOLD_MS = 500;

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
	const openMenu = useMessageMenu();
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
				openMenu(actions);
			}}
		>
			{children}
		</Pressable>
	);
}
