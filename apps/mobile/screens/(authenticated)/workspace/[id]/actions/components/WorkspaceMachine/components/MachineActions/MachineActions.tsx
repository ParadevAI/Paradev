import { useLingui } from "@lingui/react/macro";
import { CpuIcon, MoonIcon, RotateCwIcon } from "lucide-react-native";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { ListRowValue } from "@/screens/(authenticated)/components/ListRowValue";

export function MachineActions({
	sizeName,
	awake,
	busy,
	onResize,
	onRestart,
	onSleep,
}: {
	sizeName: string;
	awake: boolean;
	busy: boolean;
	onResize: () => void;
	onRestart: () => void;
	onSleep: () => void;
}) {
	const { t } = useLingui();
	const theme = useTheme();
	const stacked = useWindowDimensions().fontScale > 1.5;
	return (
		<View className="mt-9">
			<View className="flex-row items-center gap-2">
				<Text className="text-muted-foreground text-[15px]">
					{t({ message: "Machine" })}
				</Text>
				{busy ? <ActivityIndicator size={12} /> : null}
			</View>
			<ListRow
				icon={<CpuIcon size={19} color={theme.foreground} />}
				label={t({ message: "Machine size" })}
				onPress={busy ? undefined : onResize}
				subtitle={stacked ? sizeName : undefined}
				trailing={stacked ? null : <ListRowValue value={sizeName} />}
			/>
			<ListRow
				icon={<RotateCwIcon size={19} color={theme.foreground} />}
				label={t({ message: "Restart" })}
				onPress={busy ? undefined : onRestart}
				isLast={!awake}
			/>
			{awake ? (
				<ListRow
					icon={<MoonIcon size={19} color={theme.foreground} />}
					label={t({ message: "Put to sleep" })}
					onPress={busy ? undefined : onSleep}
					isLast
				/>
			) : null}
		</View>
	);
}
