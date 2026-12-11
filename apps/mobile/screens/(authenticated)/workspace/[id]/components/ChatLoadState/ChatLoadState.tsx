import { useLingui } from "@lingui/react/macro";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import { useDelayElapsed } from "../../hooks/useDelayElapsed";

const SLOW_LOAD_MS = 500;

export function ChatLoadState({
	empty,
	loading,
	immediate = false,
}: {
	empty: boolean;
	loading: boolean;
	/** A cloud chat: the screen has just said "Loading chat", so a delay would leave only the composer. */
	immediate?: boolean;
}) {
	const { t } = useLingui();
	const slow = useDelayElapsed(loading, SLOW_LOAD_MS);
	if (!empty || !loading || !(immediate || slow)) return null;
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
