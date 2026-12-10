import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { RowDetailPart } from "./utils/rowDetailParts";

// Yoga shares a shortfall by weight, so each part takes nearly all of it before the part to its left.
const SHRINK_STEP = 1000;

/**
 * A workspace row's muted second line, one line unless `wrap`: the parts
 * truncate from the right, so the state and the diff before a long branch stay whole.
 */
export function RowDetailLine({
	parts,
	wrap = false,
}: {
	parts: RowDetailPart[];
	wrap?: boolean;
}) {
	if (wrap) {
		return (
			<Text className="text-muted-foreground mt-1 text-[14px]">
				{parts.map((part, index) => (
					<Text
						key={part.key}
						className={cn(
							"text-[14px]",
							part.ink ?? "text-muted-foreground",
							part.key === "diff" && "tabular-nums",
						)}
					>
						{index > 0 ? " · " : null}
						{part.text}
					</Text>
				))}
			</Text>
		);
	}
	return (
		<View className="mt-1 flex-row">
			{parts.map((part, index) => (
				<Text
					key={part.key}
					className="text-muted-foreground text-[14px]"
					style={{ flexShrink: SHRINK_STEP ** index }}
					numberOfLines={1}
				>
					{index > 0 ? " · " : null}
					<Text
						className={cn(
							"text-[14px]",
							part.ink ?? "text-muted-foreground",
							part.key === "diff" && "tabular-nums",
						)}
					>
						{part.text}
					</Text>
				</Text>
			))}
		</View>
	);
}
