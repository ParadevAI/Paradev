import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Text } from "@/components/ui/text";
import { useTheme } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

interface QueuedPromptEditorProps {
	initialText: string;
	onSave: (text: string) => void;
	onCancel: () => void;
}

export function QueuedPromptEditor({
	initialText,
	onSave,
	onCancel,
}: QueuedPromptEditorProps) {
	const { t } = useLingui();
	const theme = useTheme();
	const [text, setText] = useState(initialText);
	const trimmed = text.trim();
	const canSave = trimmed !== "" && trimmed !== initialText;

	return (
		<View className="gap-2 py-2.5">
			<TextInput
				accessibilityLabel={t({ message: "Edit queued message" })}
				autoFocus
				className="text-foreground min-h-11 rounded-xl bg-white/5 px-3 py-2.5 text-[15px]"
				multiline
				textAlignVertical="top"
				selectionColor={theme.foreground}
				onChangeText={setText}
				value={text}
			/>
			<View className="flex-row justify-end gap-2">
				<Pressable
					accessibilityRole="button"
					className="rounded-full bg-white/10 px-3 py-1.5 active:opacity-70"
					onPress={onCancel}
				>
					<Text className="text-foreground text-[13px] font-medium">
						<Trans>Cancel</Trans>
					</Text>
				</Pressable>
				<Pressable
					accessibilityRole="button"
					accessibilityState={{ disabled: !canSave }}
					className={cn(
						"rounded-full bg-white px-3 py-1.5 active:opacity-70",
						!canSave && "opacity-40",
					)}
					disabled={!canSave}
					onPress={() => onSave(text)}
				>
					<Text className="text-[13px] font-medium text-black">
						<Trans>Save</Trans>
					</Text>
				</Pressable>
			</View>
		</View>
	);
}
