import { Trans } from "@lingui/react/macro";
import type { ToolContent } from "@superset/chat/protocol";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { OutputPreview } from "../../../OutputPreview";
import { TextContent } from "../../../TextContent";

export function TerminalContent({
	content,
}: {
	content: Extract<ToolContent, { type: "terminal" }>;
}) {
	const output = content.output.trimEnd();
	return (
		<View className="gap-1">
			<TextContent text={`$ ${content.command}`} />
			{content.truncated ? (
				<Text className="text-muted-foreground text-xs">
					<Trans>Output truncated</Trans>
				</Text>
			) : null}
			{output ? (
				<OutputPreview from="end" text={output}>
					{(visible) => (
						<Text className="font-mono text-foreground text-xs" selectable>
							{visible}
						</Text>
					)}
				</OutputPreview>
			) : null}
			{content.exitCode !== undefined ? (
				<Text
					className={cn(
						"font-mono text-xs",
						content.exitCode === 0
							? "text-muted-foreground"
							: "text-destructive",
					)}
				>
					<Trans>exit {content.exitCode}</Trans>
				</Text>
			) : null}
		</View>
	);
}
