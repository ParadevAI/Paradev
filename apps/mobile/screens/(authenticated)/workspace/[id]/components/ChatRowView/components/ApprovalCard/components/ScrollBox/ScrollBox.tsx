import type { ReactNode, RefObject } from "react";
import { useRef } from "react";
import { ScrollView, type ScrollViewInstance } from "react-native";
import { cn } from "@/lib/utils";

/** Text of any length in a bounded height, so the choices below stay near. */
export function ScrollBox({
	children,
	className,
	contentClassName,
	ref,
}: {
	children: ReactNode;
	className?: string;
	contentClassName?: string;
	ref?: RefObject<ScrollViewInstance | null>;
}) {
	const own = useRef<ScrollViewInstance>(null);
	const scroller = ref ?? own;
	return (
		<ScrollView
			alwaysBounceVertical={false}
			className={cn("max-h-40 grow-0", className)}
			contentContainerClassName={contentClassName}
			nestedScrollEnabled
			onContentSizeChange={() => scroller.current?.flashScrollIndicators()}
			persistentScrollbar
			ref={scroller}
		>
			{children}
		</ScrollView>
	);
}
