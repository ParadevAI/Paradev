import { Plural } from "@lingui/react/macro";
import type { ToolCall } from "@superset/chat/protocol";
import { ListChecks } from "lucide-react-native";
import { View } from "react-native";
import { ToolCallRow } from "@/components/ai-elements/tool-call-row";
import { Text } from "@/components/ui/text";
import { ToolCallItem } from "../ToolCallItem";
import { ToolStatusLabel } from "../ToolStatusLabel";

export function ToolRunItem({ items }: { items: ToolCall[] }) {
	const count = items.length;
	const failed = items.some((item) => item.status === "failed");
	return (
		<ToolCallRow
			icon={ListChecks}
			statusNode={failed ? <ToolStatusLabel status="failed" /> : null}
			title={
				<Text
					className="min-w-0 shrink text-muted-foreground text-xs"
					numberOfLines={1}
				>
					<Plural value={count} one="# step" other="# steps" />
				</Text>
			}
		>
			<View className="gap-0.5 pl-2">
				{items.map((item) => (
					<ToolCallItem item={item} key={item.id} />
				))}
			</View>
		</ToolCallRow>
	);
}
