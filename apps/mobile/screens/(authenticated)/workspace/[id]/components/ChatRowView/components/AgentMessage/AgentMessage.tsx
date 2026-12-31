import { useLingui } from "@lingui/react/macro";
import { Split } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { MessageResponse } from "@/components/ai-elements/message";
import { Icon } from "@/components/ui/icon";
import { useMessageMenu } from "../../hooks/useMessageMenu";
import { CopyMessageButton } from "../CopyMessageButton";
import { AGENT_MARKDOWN_STYLE } from "./constants";

export function AgentMessage({
	text,
	streaming,
	onBranch,
}: {
	text: string;
	streaming: boolean;
	onBranch?: () => void;
}) {
	const { t } = useLingui();
	const openMenu = useMessageMenu();
	return (
		<View className="w-full gap-1">
			<MessageResponse
				markdownStyle={AGENT_MARKDOWN_STYLE}
				streaming={streaming}
			>
				{text}
			</MessageResponse>
			{streaming || !text ? null : (
				<View className="-ml-1.5 flex-row items-center">
					<CopyMessageButton text={text} />
					{onBranch ? (
						<Pressable
							accessibilityLabel={t({ message: "Branch from here" })}
							accessibilityRole="button"
							className="web:hover:bg-white/10 size-8 items-center justify-center rounded-lg active:bg-white/10"
							onPress={() =>
								openMenu([
									{
										label: t({ message: "Branch from here" }),
										onPress: onBranch,
									},
								])
							}
						>
							<View style={{ transform: [{ rotate: "90deg" }] }}>
								<Icon as={Split} className="text-muted-foreground size-5" />
							</View>
						</Pressable>
					) : null}
				</View>
			)}
		</View>
	);
}
