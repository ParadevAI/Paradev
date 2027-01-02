import { useLingui } from "@lingui/react/macro";
import * as Clipboard from "expo-clipboard";
import { Check, Copy, SquareTerminal } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

const COPIED_MS = 2_000;

export function CommandBox({
	command,
	preview,
}: {
	/** What the copy button copies. */
	command: string;
	preview: string;
}) {
	const { t } = useLingui();
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(false), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);

	return (
		<View className="flex-row items-start rounded-lg bg-black/40">
			<View
				accessibilityLabel={t({ message: "Run this command?" })}
				accessible
				className="py-2 pl-3"
			>
				<Icon as={SquareTerminal} className="text-muted-foreground size-4" />
			</View>
			<Text
				className="text-foreground min-w-0 flex-1 py-2 pl-2 font-mono text-xs"
				selectable
			>
				{preview}
			</Text>
			<Pressable
				accessibilityLabel={
					copied ? t({ message: "Copied" }) : t({ message: "Copy command" })
				}
				accessibilityRole="button"
				className="p-2.5 active:opacity-60"
				hitSlop={8}
				onPress={() =>
					void Clipboard.setStringAsync(command).then(setCopied, () => {})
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
