import { useLingui } from "@lingui/react/macro";
import { Split } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { MessageResponse } from "@/components/ai-elements/message";
import { Icon } from "@/components/ui/icon";
import { useMessageMenu } from "../../hooks/useMessageMenu";
import { copyMessage } from "../../utils/copyMessage";
import { menuOnLongPress } from "../../utils/menuOnLongPress";
import { CopyMessageButton } from "../CopyMessageButton";
import { MessageHoldArea } from "../MessageHoldArea";
import { AGENT_MARKDOWN_STYLE } from "./constants";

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
	const openMenu = useMessageMenu();
	const branch = onBranch
		? [{ label: t({ message: "Branch from here" }), onPress: onBranch }]
		: [];

	const copy = text
		? [
				{
					label: t({ message: "Copy message" }),
					onPress: () => copyMessage(text),
				},
			]
		: [];

	return (
		<View className="w-full gap-1">
			<MessageHoldArea actions={[...copy, ...branch]}>
				<MessageResponse
					markdownStyle={AGENT_MARKDOWN_STYLE}
					selectable={!menuOnLongPress}
					streaming={streaming}
				>
					{text}
				</MessageResponse>
			</MessageHoldArea>
			{showActions || (!menuOnLongPress && !streaming) ? (
				<View className="-ml-1.5 flex-row items-center">
					<CopyMessageButton text={text} />
					{onBranch ? (
						<Pressable
							accessibilityLabel={t({ message: "Branch from here" })}
							accessibilityRole="button"
							className="web:hover:bg-white/10 size-8 items-center justify-center rounded-lg active:bg-white/10"
							onPress={() => openMenu(branch)}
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
