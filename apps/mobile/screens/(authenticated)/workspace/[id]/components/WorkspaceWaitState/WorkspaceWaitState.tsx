import { Trans, useLingui } from "@lingui/react/macro";
import { useContext } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import { useDelayElapsed } from "../../hooks/useDelayElapsed";
import { LoadClockContext } from "../../hooks/useLoadClock";

const SHOW_AFTER_MS = 500;
const SLOW_AFTER_MS = 45_000;

export function WorkspaceWaitState() {
	const { t } = useLingui();
	const shown = useDelayElapsed(
		true,
		SHOW_AFTER_MS,
		useContext(LoadClockContext),
	);
	const slow = useDelayElapsed(true, SLOW_AFTER_MS);
	if (!shown) return null;
	return (
		<View
			accessibilityLabel={t({ message: "Loading" })}
			accessibilityLiveRegion="polite"
			className="flex-1 items-center justify-center gap-3 p-4"
		>
			<WaveSpinner color={LOADING_COLOR} />
			{slow ? (
				<Text className="text-muted-foreground max-w-[280px] text-center text-xs leading-relaxed">
					<Trans>Taking longer than usual. It keeps going if you leave.</Trans>
				</Text>
			) : null}
		</View>
	);
}
