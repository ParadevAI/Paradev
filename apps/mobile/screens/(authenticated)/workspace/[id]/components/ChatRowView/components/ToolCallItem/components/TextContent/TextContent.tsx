import { Text } from "@/components/ui/text";
import { OutputPreview } from "../OutputPreview";
import { withoutFence } from "./utils/withoutFence";

export function TextContent({ text }: { text: string }) {
	return (
		<OutputPreview text={withoutFence(text).trimEnd()}>
			{(visible) => (
				<Text className="font-mono text-muted-foreground text-xs" selectable>
					{visible}
				</Text>
			)}
		</OutputPreview>
	);
}
