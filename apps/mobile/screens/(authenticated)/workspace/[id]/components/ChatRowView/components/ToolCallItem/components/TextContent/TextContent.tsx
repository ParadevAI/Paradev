import { Text } from "@/components/ui/text";
import { OutputPreview } from "../OutputPreview";

export function TextContent({ text }: { text: string }) {
	return (
		<OutputPreview text={text.trimEnd()}>
			{(visible) => (
				<Text className="font-mono text-muted-foreground text-xs" selectable>
					{visible}
				</Text>
			)}
		</OutputPreview>
	);
}
