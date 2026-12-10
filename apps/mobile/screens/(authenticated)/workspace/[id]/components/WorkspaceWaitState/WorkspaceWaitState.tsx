import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { LOADING_COLOR } from "@/lib/theme";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import { useDelayElapsed } from "../../hooks/useDelayElapsed";

const SHOW_AFTER_MS = 500;

export function WorkspaceWaitState({ label }: { label?: string }) {
	const shown = useDelayElapsed(true, SHOW_AFTER_MS);
	if (!shown) return null;
	return (
		<View
			accessibilityLiveRegion="polite"
			className="flex-1 flex-row items-center justify-center gap-2 p-4"
		>
			<WaveSpinner color={LOADING_COLOR} />
			{label ? (
				<Text className="text-muted-foreground max-w-[280px] text-sm">
					{label}
				</Text>
			) : null}
		</View>
	);
}
