import { useLingui } from "@lingui/react/macro";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";

export function ConnectionPill({
	label,
	detail,
	trailing,
	top,
	onRetry,
}: {
	label: string;
	detail?: string;
	trailing: string | null;
	top: number;
	onRetry?: () => void;
}) {
	const { t } = useLingui();
	return (
		<View
			className="absolute inset-x-0 z-10 items-center px-4"
			pointerEvents="box-none"
			style={{ top }}
		>
			<View className="bg-popover border-border max-w-full flex-row items-center gap-2.5 rounded-full border py-1.5 pr-1.5 pl-3 shadow-md">
				<WaveSpinner color={LOADING_COLOR} />
				<Text
					accessibilityHint={detail}
					accessibilityLiveRegion="polite"
					className="text-popover-foreground shrink text-sm font-medium"
					numberOfLines={1}
				>
					{label}
				</Text>
				{trailing ? (
					<Text className="text-muted-foreground text-sm tabular-nums">
						{trailing}
					</Text>
				) : null}
				<View className={onRetry ? "bg-border h-4 w-px" : "hidden"} />
				<Pressable
					accessibilityRole="button"
					className={
						onRetry
							? "bg-accent rounded-full px-2.5 py-0.5 active:opacity-70"
							: "hidden"
					}
					hitSlop={8}
					onPress={onRetry}
				>
					<Text className="text-accent-foreground text-sm font-medium">
						{t({ message: "Retry" })}
					</Text>
				</Pressable>
			</View>
		</View>
	);
}
