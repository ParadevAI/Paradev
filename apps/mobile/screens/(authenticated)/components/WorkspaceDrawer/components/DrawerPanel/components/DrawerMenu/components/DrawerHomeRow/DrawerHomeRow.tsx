import { useLingui } from "@lingui/react/macro";
import { House } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

interface DrawerHomeRowProps {
	onPress: () => void;
}

export function DrawerHomeRow({ onPress }: DrawerHomeRowProps) {
	const { t } = useLingui();
	return (
		<View className="px-1">
			<Pressable
				accessibilityRole="button"
				onPress={onPress}
				className="web:hover:bg-accent/60 min-h-10 flex-row items-center gap-3 rounded-xl px-3 py-2 active:bg-accent"
				ph-label="drawer-home"
			>
				<View className="size-6 items-center justify-center">
					<Icon
						as={House}
						className="text-foreground size-5"
						strokeWidth={1.75}
					/>
				</View>
				<Text
					className="min-w-0 flex-1 text-[15px] font-medium"
					numberOfLines={1}
				>
					{t({ message: "Home" })}
				</Text>
			</Pressable>
		</View>
	);
}
