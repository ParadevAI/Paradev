import type { ToolContent } from "@superset/chat/protocol";
import { useMemo } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { Diffstat } from "../../../../../../../Diffstat";
import { diffText } from "../../../../utils/diffText";
import { OutputPreview } from "../../../OutputPreview";
import { diffBlocks } from "./utils/diffBlocks";

const BLOCK_CLASS = {
	add: "border-l-green-500 bg-green-500/10",
	del: "border-l-red-500 bg-red-500/10",
	context: "border-l-transparent",
};

const LINE_CLASS = {
	add: "text-green-700 dark:text-green-400",
	del: "text-red-700 dark:text-red-400",
	context: "text-muted-foreground",
};

export function DiffContent({
	content,
}: {
	content: Extract<ToolContent, { type: "diff" }>;
}) {
	const diff = useMemo(() => diffText(content), [content]);
	return (
		<View className="gap-1">
			<View className="flex-row items-center gap-2">
				<Text className="min-w-0 shrink font-mono text-foreground text-xs">
					{content.path}
				</Text>
				{diff.stats ? <Diffstat {...diff.stats} className="text-xs" /> : null}
			</View>
			<OutputPreview text={diff.text}>
				{(visible) =>
					diffBlocks(visible).map((block) => (
						<View
							className={cn("border-l-2 pl-1.5", BLOCK_CLASS[block.kind])}
							key={block.start}
						>
							<Text
								className={cn("font-mono text-xs", LINE_CLASS[block.kind])}
								selectable
							>
								{block.text}
							</Text>
						</View>
					))
				}
			</OutputPreview>
		</View>
	);
}
