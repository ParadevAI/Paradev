import { useLingui } from "@lingui/react/macro";
import { View } from "react-native";
import { Text } from "@/components/ui/text";

export function Heading({ title, name }: { title: string; name: string }) {
	const { t } = useLingui();
	return (
		<View className="items-center gap-1">
			<Text className="text-center text-lg font-semibold">{title}</Text>
			<Text
				className="text-muted-foreground text-center text-[15px]"
				numberOfLines={1}
			>
				{name ||
					t({
						message: "Untitled workspace",
					})}
			</Text>
		</View>
	);
}
