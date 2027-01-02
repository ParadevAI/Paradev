import type { ApprovalRequest } from "@superset/chat/protocol";
import { useMemo } from "react";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { ScrollBox } from "../ScrollBox";
import { detailText } from "./utils/detailText";

export function DetailBox({
	detail,
}: {
	detail: NonNullable<ApprovalRequest["detail"]>;
}) {
	const text = useMemo(() => detailText(detail), [detail]);
	return (
		<View className="rounded-lg bg-black/40">
			<ScrollBox contentClassName="px-3 py-2">
				<Text className="text-muted-foreground font-mono text-xs" selectable>
					{text}
				</Text>
			</ScrollBox>
		</View>
	);
}
