import { View } from "react-native";
import { useConversation } from "@/components/ai-elements/conversation";

/** Moves the message into view when its edit starts, and when the keyboard or the composer resizes the list. */
export function RevealEditedMessage({
	index,
	top,
	bottom,
}: {
	index: number;
	top: number;
	bottom: number;
}) {
	const { reveal } = useConversation();
	return (
		<View
			className="absolute inset-0"
			onLayout={() =>
				requestAnimationFrame(() => reveal({ index, top, bottom }))
			}
			pointerEvents="none"
		/>
	);
}
