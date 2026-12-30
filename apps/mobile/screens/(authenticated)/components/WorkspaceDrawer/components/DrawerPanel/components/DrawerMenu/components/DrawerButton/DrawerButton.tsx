import type { LucideIcon } from "lucide-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/ui/icon";

interface DrawerButtonProps {
	icon: LucideIcon;
	accessibilityLabel: string;
	onPress: () => void;
	phLabel: string;
}

export function DrawerButton({
	icon,
	accessibilityLabel,
	onPress,
	phLabel,
}: DrawerButtonProps) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel}
			onPress={onPress}
			hitSlop={6}
			className="bg-secondary web:hover:bg-accent size-11 items-center justify-center rounded-full active:opacity-70"
			ph-label={phLabel}
		>
			<Icon as={icon} className="text-foreground size-5" strokeWidth={1.75} />
		</Pressable>
	);
}
