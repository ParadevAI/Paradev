import type { ReactNode, RefObject } from "react";
import { useRef } from "react";
import {
	ScrollView,
	type ScrollViewInstance,
	useWindowDimensions,
} from "react-native";
import { cn } from "@/lib/utils";

const MAX_HEIGHT = 160;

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
	const { fontScale, height } = useWindowDimensions();
	return (
		<ScrollView
			alwaysBounceVertical={false}
			className={cn("grow-0", className)}
			contentContainerClassName={contentClassName}
			nestedScrollEnabled
			onContentSizeChange={() => scroller.current?.flashScrollIndicators()}
			persistentScrollbar
			ref={scroller}
			style={{ maxHeight: Math.min(MAX_HEIGHT * fontScale, height / 2) }}
		>
			{children}
		</ScrollView>
	);
}
