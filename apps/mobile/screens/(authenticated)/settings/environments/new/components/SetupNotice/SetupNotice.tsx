import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";

/** What stands in the way of the next step, and the buttons that clear it. */
export function SetupNotice({
	title,
	message,
	detail,
	children,
}: {
	title?: string;
	message: string;
	detail?: string;
	children?: ReactNode;
}) {
	const theme = useTheme();
	return (
		<View className="mx-auto w-full max-w-[420px] items-center gap-3 px-6 py-16">
			{title ? (
				<Text className="text-center text-base font-medium">{title}</Text>
			) : null}
			<Text
				className="text-center text-sm leading-5"
				style={{ color: theme.mutedForeground }}
			>
				{message}
			</Text>
			{detail ? (
				<Text
					className="text-center text-sm leading-5"
					style={{ color: theme.mutedForeground }}
				>
					{detail}
				</Text>
			) : null}
			{children}
		</View>
	);
}
