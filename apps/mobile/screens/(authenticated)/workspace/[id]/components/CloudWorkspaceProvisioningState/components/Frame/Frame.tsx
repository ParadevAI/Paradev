import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

export function Frame({
	icon,
	iconClassName,
	children,
}: {
	icon: LucideIcon;
	iconClassName: string;
	children: ReactNode;
}) {
	return (
		<View className="flex-1 items-center justify-center px-8">
			<View className="w-full max-w-md items-center gap-5">
				<Icon
					as={icon}
					className={cn("size-12", iconClassName)}
					strokeWidth={1.25}
				/>
				{children}
			</View>
		</View>
	);
}
