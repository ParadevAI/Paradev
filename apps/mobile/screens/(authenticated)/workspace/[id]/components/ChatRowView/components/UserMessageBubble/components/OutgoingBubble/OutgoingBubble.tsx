import type { ReactNode } from "react";
import Animated, {
	useAnimatedStyle,
	withTiming,
} from "react-native-reanimated";
import { cn } from "@/lib/utils";

export function OutgoingBubble({
	dimmed = false,
	highlighted = false,
	className,
	children,
}: {
	dimmed?: boolean;
	highlighted?: boolean;
	className?: string;
	children: ReactNode;
}) {
	const fade = useAnimatedStyle(() => ({
		opacity: withTiming(dimmed ? 0.55 : 1, { duration: 160 }),
	}));
	return (
		<Animated.View
			className={cn(
				"max-w-[82%] gap-1.5 self-end rounded-[22px] bg-[#2F2F2F] px-4 py-2.5",
				highlighted && "outline-2 outline-foreground",
				className,
			)}
			style={fade}
		>
			{children}
		</Animated.View>
	);
}
