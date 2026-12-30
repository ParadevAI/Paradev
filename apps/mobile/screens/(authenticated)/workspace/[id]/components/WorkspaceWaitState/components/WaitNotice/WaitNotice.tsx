import { Trans, useLingui } from "@lingui/react/macro";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";

/** The text hangs below the spinner, so the spinner stays in place when a label arrives or changes. */
export function WaitNotice({ label, slow }: { label?: string; slow: boolean }) {
	const { t } = useLingui();
	return (
		<View
			accessibilityLabel={label ?? t({ message: "Loading" })}
			accessibilityLiveRegion="polite"
			className="flex-1 items-center justify-center"
		>
			<WaveSpinner color={LOADING_COLOR} />
			<View className="absolute inset-x-4 top-1/2 mt-[18px] items-center">
				<Text className="text-muted-foreground max-w-[280px] text-center text-xs leading-relaxed">
					{slow ? (
						<Trans>
							Taking longer than usual. It keeps going if you leave.
						</Trans>
					) : (
						label
					)}
				</Text>
			</View>
		</View>
	);
}
