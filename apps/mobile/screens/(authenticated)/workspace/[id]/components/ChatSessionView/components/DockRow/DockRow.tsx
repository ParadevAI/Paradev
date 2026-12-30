import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { DOCK_CHIP_HEIGHT } from "../DockChip";

const SCROLL_TO_BOTTOM_SPACE = DOCK_CHIP_HEIGHT + 8;

export function DockRow({ children }: { children: ReactNode }) {
	return (
		<ScrollView
			alwaysBounceHorizontal={false}
			contentContainerClassName="gap-2"
			horizontal
			keyboardShouldPersistTaps="handled"
			showsHorizontalScrollIndicator={false}
			style={{
				alignSelf: "flex-start",
				flexGrow: 0,
				marginRight: SCROLL_TO_BOTTOM_SPACE,
			}}
		>
			{children}
		</ScrollView>
	);
}
