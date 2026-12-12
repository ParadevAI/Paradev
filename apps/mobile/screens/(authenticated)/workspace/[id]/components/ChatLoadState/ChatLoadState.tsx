import { useLingui } from "@lingui/react/macro";
import { useContext } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import { useDelayElapsed } from "../../hooks/useDelayElapsed";
import { LoadClockContext } from "../../hooks/useLoadClock";

const SLOW_LOAD_MS = 500;

export function ChatLoadState({
	empty,
	loading,
}: {
	empty: boolean;
	loading: boolean;
}) {
	const { t } = useLingui();
	const slow = useDelayElapsed(
		loading,
		SLOW_LOAD_MS,
		useContext(LoadClockContext),
	);
	if (!empty || !loading || !slow) return null;
	return (
		<View
			accessibilityLiveRegion="polite"
			className="absolute inset-0 flex-row items-center justify-center gap-2 p-4"
			pointerEvents="none"
		>
			<WaveSpinner color={LOADING_COLOR} />
			<Text className="text-muted-foreground text-sm">
				{t({ message: "Loading chat" })}
			</Text>
		</View>
	);
}
