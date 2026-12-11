import type { ReactNode } from "react";
import { View } from "react-native";
import { useConversation } from "@/components/ai-elements/conversation";

/** The list does not follow its footer's growth, so a notice under the last row scrolls itself into view. */
export function NoticeFooter({ children }: { children: ReactNode }) {
	const { isAtBottom, scrollToBottom } = useConversation();
	return (
		<View
			onLayout={() => {
				if (isAtBottom) scrollToBottom();
			}}
		>
			{children}
		</View>
	);
}
