import { Trans, useLingui } from "@lingui/react/macro";
import { X } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { PressableScale } from "@/screens/(authenticated)/components/PressableScale";

/** Says that only one turn's changes are listed, and leads back to all of them. */
export function TurnScopeRow({ onShowAll }: { onShowAll: () => void }) {
	const { t } = useLingui();
	return (
		<View className="flex-row px-4 py-2.5">
			<PressableScale
				accessibilityLabel={t({ message: "Show all changes" })}
				accessibilityRole="button"
				className="bg-accent flex-row items-center gap-1.5 rounded-full py-1.5 pr-2.5 pl-3"
				hitSlop={8}
				onPress={onShowAll}
			>
				<Text className="text-accent-foreground font-medium text-[13px]">
					<Trans>This turn</Trans>
				</Text>
				<Icon as={X} className="text-muted-foreground size-3.5" />
			</PressableScale>
		</View>
	);
}
