import { View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { PingDot } from "@/screens/(authenticated)/components/PingDot";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";

/** A row's attention marker, for a collapsed header that hides the row. */
export function AttentionMark({ attention }: { attention: TerminalAttention }) {
	const theme = useTheme();
	if (attention === "working") return <WaveSpinner color={theme.foreground} />;
	if (attention === "permission") return <PingDot color="#eab308" size={7} />;
	if (attention === "failed") return <PingDot color="#ef4444" size={7} />;
	return <View className="bg-green-500 size-2 rounded-full" />;
}
