import { useLingui } from "@lingui/react/macro";
import type { CommandDeletion } from "@superset/chat/core";
import * as Clipboard from "expo-clipboard";
import { Check, Copy } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
	Pressable,
	ScrollView,
	type ScrollViewInstance,
	View,
} from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

const COPIED_MS = 2_000;

export function CommandBox({
	command,
	deletion,
}: {
	command: string;
	deletion?: CommandDeletion | undefined;
}) {
	const { t } = useLingui();
	const scroller = useRef<ScrollViewInstance>(null);
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);

	return (
		<View className="flex-row items-start rounded-lg bg-black/40">
			<ScrollView
				className="max-h-40 min-w-0 flex-1"
				contentContainerClassName="py-2 pl-3"
				nestedScrollEnabled
				onContentSizeChange={() => scroller.current?.flashScrollIndicators()}
				persistentScrollbar
				ref={scroller}
			>
				<Text className="text-foreground font-mono text-xs" selectable>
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
			</ScrollView>
			<Pressable
				accessibilityLabel={
					copied ? t({ message: "Copied" }) : t({ message: "Copy command" })
				}
				accessibilityRole="button"
				className="p-2.5 active:opacity-60"
				hitSlop={8}
				onPress={() =>
					void Clipboard.setStringAsync(command).then(
						() => setCopied(true),
						() => {},
					)
				}
			>
				<Icon
					as={copied ? Check : Copy}
					className="text-muted-foreground size-4"
				/>
			</Pressable>
		</View>
	);
}
