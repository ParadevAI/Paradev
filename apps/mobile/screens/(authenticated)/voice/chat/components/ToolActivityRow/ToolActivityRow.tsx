import { Check, X } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import type { ToolActivityStatus } from "@/lib/voice/voiceStore";
import { WaveSpinner } from "@/screens/(authenticated)/components/WaveSpinner";
import { toolLabel } from "./utils/toolLabel";

/** One function call in the transcript: what it is doing, then whether it worked. */
export function ToolActivityRow({
	name,
	subject,
	status,
}: {
	name: string;
	subject: string | null;
	status: ToolActivityStatus;
}) {
	const label = toolLabel(name, subject);
	const theme = useTheme();
	return (
		<View className="bg-secondary/70 flex-row items-center gap-2 self-start rounded-full py-1.5 pl-2.5 pr-3">
			{status === "running" ? (
				<WaveSpinner color={theme.mutedForeground} />
			) : status === "done" ? (
				<Icon as={Check} className="text-muted-foreground size-3.5" />
			) : (
				<Icon as={X} className="text-destructive size-3.5" />
			)}
			<Text className="text-muted-foreground shrink text-[13px]">{label}</Text>
		</View>
	);
}
