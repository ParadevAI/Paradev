import { useFormat } from "@superset/i18n/react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";
import { AgentMark } from "@/screens/(authenticated)/(home)/new-session/agent";
import type { TerminalRowData } from "../../../../hooks/useHostTerminals";

const MAX_SESSION_MARKS = 3;

export function SessionMarks({
	sessions,
}: {
	sessions: Pick<TerminalRowData, "terminalId" | "agentId">[];
}) {
	const theme = useTheme();
	const { formatNumber } = useFormat();
	return (
		<View className="flex-row items-center">
			{sessions.slice(0, MAX_SESSION_MARKS).map((session, index) => (
				<View
					key={session.terminalId}
					className={cn(
						"bg-secondary size-6 items-center justify-center rounded-full",
						index > 0 && "-ml-2",
					)}
				>
					<AgentMark
						agentId={session.agentId ?? ""}
						size={12}
						color={theme.mutedForeground}
					/>
				</View>
			))}
			{sessions.length > MAX_SESSION_MARKS ? (
				<Text className="text-muted-foreground pl-1 text-[14px] tabular-nums">
					+{formatNumber(sessions.length - MAX_SESSION_MARKS)}
				</Text>
			) : null}
		</View>
	);
}
