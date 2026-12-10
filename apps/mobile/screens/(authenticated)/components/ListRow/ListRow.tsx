import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

export function ListRow({
	icon,
	label,
	subtitle,
	subtitleLines = 1,
	trailing,
	onPress,
	isLast,
	destructive,
}: {
	icon?: ReactNode;
	label: string;
	subtitle?: string;
	subtitleLines?: number;
	trailing?: ReactNode;
	onPress?: () => void;
	isLast?: boolean;
	destructive?: boolean;
}) {
	const theme = useTheme();
	return (
		<Pressable
			onPress={onPress}
			disabled={!onPress}
			// Not the row's own label: some of these are host names.
			ph-label="list-row"
			className="active:opacity-60 web:hover:opacity-80 flex-row items-center gap-3 py-4"
			style={
				isLast
					? undefined
					: {
							borderBottomColor: theme.border,
							borderBottomWidth: StyleSheet.hairlineWidth,
						}
			}
		>
			{icon ? <View className="w-7 items-center">{icon}</View> : null}
			<View className="flex-1">
				<Text
					className="text-base"
					style={{
						color: destructive ? theme.destructive : theme.foreground,
					}}
				>
					{label}
				</Text>
				{subtitle ? (
					<Text
						className="text-sm"
						style={{ color: theme.mutedForeground }}
						numberOfLines={subtitleLines}
					>
						{subtitle}
					</Text>
				) : null}
			</View>
			<View className="max-w-[60%] flex-row items-center justify-end gap-2">
				{trailing}
			</View>
		</Pressable>
	);
}
