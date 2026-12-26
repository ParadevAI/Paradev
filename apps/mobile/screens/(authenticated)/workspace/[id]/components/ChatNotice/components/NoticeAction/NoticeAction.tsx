import { Pressable } from "react-native";
import { Text } from "@/components/ui/text";

export function NoticeAction({
	label,
	onPress,
}: {
	label: string;
	onPress: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			className="rounded-md px-3 py-1.5 active:opacity-70"
			hitSlop={8}
			onPress={onPress}
		>
			<Text className="text-muted-foreground text-[13px] font-medium">
				{label}
			</Text>
		</Pressable>
	);
}
