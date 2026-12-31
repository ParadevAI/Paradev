import { useLingui } from "@lingui/react/macro";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Check, Copy, Split } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { MessageResponse } from "@/components/ai-elements/message";
import { Icon } from "@/components/ui/icon";
import { AGENT_MARKDOWN_STYLE } from "./constants";
import { branchOnLongPress } from "./utils/branchOnLongPress";

const COPIED_MS = 1500;
// iOS reports a held link after about half a second and does not cancel this touch.
const BRANCH_HOLD_MS = 700;

export function AgentMessage({
	text,
	streaming,
	showActions,
	onBranch,
}: {
	text: string;
	streaming: boolean;
	showActions: boolean;
	onBranch?: () => void;
}) {
	const { t } = useLingui();
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);

	const copy = () => {
		void Clipboard.setStringAsync(text);
		void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
		setCopied(true);
	};

	const linkHeld = useRef(false);
	const onLinkLongPress = useCallback(() => {
		linkHeld.current = true;
	}, []);

	const response = (
		<MessageResponse
			markdownStyle={AGENT_MARKDOWN_STYLE}
			onLinkLongPress={onLinkLongPress}
			streaming={streaming}
		>
			{text}
		</MessageResponse>
	);

	return (
		<View className="w-full gap-1">
			{branchOnLongPress && onBranch ? (
				<Pressable
					delayLongPress={BRANCH_HOLD_MS}
					onPressIn={() => {
						linkHeld.current = false;
					}}
					onLongPress={() => {
						if (linkHeld.current) return;
						void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
						onBranch();
					}}
				>
					{response}
				</Pressable>
			) : (
				response
			)}
			{showActions ? (
				<View className="-ml-1.5 flex-row items-center">
					<Pressable
						accessibilityLabel={
							copied ? t({ message: "Copied" }) : t({ message: "Copy message" })
						}
						accessibilityRole="button"
						className="web:hover:bg-white/10 size-8 items-center justify-center rounded-lg active:bg-white/10"
						onPress={copy}
					>
						<Icon
							as={copied ? Check : Copy}
							className="text-muted-foreground size-5"
						/>
					</Pressable>
					{onBranch ? (
						<Pressable
							accessibilityLabel={t({ message: "Branch from here" })}
							accessibilityRole="button"
							className="web:hover:bg-white/10 size-8 items-center justify-center rounded-lg active:bg-white/10"
							onPress={onBranch}
						>
							<View style={{ transform: [{ rotate: "90deg" }] }}>
								<Icon as={Split} className="text-muted-foreground size-5" />
							</View>
						</Pressable>
					) : null}
				</View>
			) : null}
		</View>
	);
}
