import { Trans, useLingui } from "@lingui/react/macro";
import { useWindowDimensions, View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";

const SPINNER_TOP = 0.42;

/** The spinner sits at a share of the window, so a composer that appears below does not move it. The text hangs below the spinner, so the spinner stays in place when a label arrives or changes. */
export function WaitNotice({ label, slow }: { label?: string; slow: boolean }) {
	const { t } = useLingui();
	const { height } = useWindowDimensions();
	return (
		<View
			accessibilityLabel={label ?? t({ message: "Loading" })}
			accessibilityLiveRegion="polite"
			className="flex-1 items-center"
			style={{ paddingTop: Math.round(height * SPINNER_TOP) }}
		>
			<WaveSpinner color={LOADING_COLOR} />
			<View className="mt-3 items-center px-4">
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
