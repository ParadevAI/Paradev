import { ChevronDown, ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

export function DisclosureToggle({
	children,
	expanded,
	onToggle,
}: {
	children: ReactNode;
	expanded: boolean;
	onToggle: () => void;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{ expanded }}
			className="flex-row items-center gap-1 self-start active:opacity-60"
			hitSlop={8}
			onPress={onToggle}
		>
			<Icon
				as={expanded ? ChevronDown : ChevronRight}
				className="text-muted-foreground size-3.5"
			/>
			<Text className="text-muted-foreground text-[13px]">{children}</Text>
		</Pressable>
	);
}
