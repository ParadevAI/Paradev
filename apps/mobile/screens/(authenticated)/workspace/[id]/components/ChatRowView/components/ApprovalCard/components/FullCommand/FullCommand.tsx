import type { CommandDeletion } from "@superset/chat/core";
import { useRef } from "react";
import {
	type ScrollViewInstance,
	type TextLayoutEvent,
	View,
} from "react-native";
import { Text } from "@/components/ui/text";
import { ScrollBox } from "../ScrollBox";
import { lineAt } from "./utils/lineAt";

export function FullCommand({
	command,
	deletion,
}: {
	command: string;
	deletion?: CommandDeletion | undefined;
}) {
	const scroller = useRef<ScrollViewInstance>(null);

	const revealDeletion = ({ nativeEvent }: TextLayoutEvent) => {
		const line = deletion && lineAt(nativeEvent.lines, deletion.start);
		if (line) scroller.current?.scrollTo({ y: line.y, animated: false });
	};

	return (
		<View className="rounded-lg bg-black/40">
			<ScrollBox contentClassName="px-3 py-2" ref={scroller}>
				<Text
					className="text-foreground font-mono text-xs"
					onTextLayout={deletion ? revealDeletion : undefined}
					selectable
				>
					{deletion ? (
						<>
							{command.slice(0, deletion.start)}
							<Text className="text-foreground bg-amber-500/30 font-mono text-xs">
								{deletion.text}
							</Text>
							{command.slice(deletion.start + deletion.text.length)}
						</>
					) : (
						command
					)}
				</Text>
			</ScrollBox>
		</View>
	);
}
