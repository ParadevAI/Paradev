import { useLingui } from "@lingui/react/macro";
import { Info } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { useMinuteClock } from "@/screens/(authenticated)/(home)/hooks/useMinuteClock";
import { LIST_GRID } from "@/screens/(authenticated)/(home)/utils/listGrid";
import { PingDot } from "@/screens/(authenticated)/components/PingDot";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import { compactTime } from "@/screens/(authenticated)/workspace/[id]/utils/compactTime";
import { useAttentionLabel } from "../../hooks/useAttentionLabel";
import type { TerminalAttention } from "../../hooks/useHostTerminals";

interface WorkspaceStatusProps {
	attention: TerminalAttention | null;
	creating: boolean;
	/** Overrides the failed label, e.g. a cloud sandbox that stopped responding. */
	failedLabel?: string | null;
	/** Shown as "5m" when nothing else needs showing. */
	lastActiveAt?: number | null;
}

/** The trailing state of a workspace row, after desktop's CloudWorkspaceStatus. */
export function WorkspaceStatus({
	attention,
	creating,
	failedLabel = null,
	lastActiveAt = null,
}: WorkspaceStatusProps) {
	const { t } = useLingui();
	const theme = useTheme();
	const attentionLabel = useAttentionLabel();
	const showTime =
		!creating && !failedLabel && attention === null && lastActiveAt !== null;
	const now = useMinuteClock(showTime);

	if (creating) {
		return (
			<View
				accessibilityLabel={t({ message: "Creating the sandbox" })}
				className={LIST_GRID.markSlot}
			>
				<WaveSpinner color={theme.mutedForeground} />
			</View>
		);
	}
	if (failedLabel || attention === "failed") {
		return (
			<View className={LIST_GRID.markSlot}>
				<Icon
					as={Info}
					accessibilityLabel={failedLabel ?? attentionLabel("failed")}
					className="size-3.5 text-red-400"
				/>
			</View>
		);
	}
	if (attention === "permission") {
		return (
			<View
				accessibilityLabel={attentionLabel("permission")}
				className={LIST_GRID.markSlot}
			>
				<PingDot color="#eab308" size={8} />
			</View>
		);
	}
	if (attention === "working") {
		return (
			<View
				accessibilityLabel={attentionLabel("working")}
				className={LIST_GRID.markSlot}
			>
				<WaveSpinner color={theme.foreground} />
			</View>
		);
	}
	if (attention === "review") {
		return (
			<View
				accessibilityLabel={attentionLabel("review")}
				className={LIST_GRID.markSlot}
			>
				<View className="size-2 rounded-full bg-green-500" />
			</View>
		);
	}
	if (!showTime || lastActiveAt === null) return null;
	return (
		<Text className="text-muted-foreground text-[11px] tabular-nums">
			{compactTime(lastActiveAt, now)}
		</Text>
	);
}
