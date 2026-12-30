import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { UserMessage } from "@superset/chat/protocol";
import { Paperclip, Pencil, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { Textarea } from "@/components/ui/textarea";
import { describePrompt } from "./utils/describePrompt";

interface QueuedPromptRowProps {
	prompt: UserMessage;
	actionable: boolean;
	onSteer: (itemId: string) => void;
	onRemove: (itemId: string) => void;
	/** Resolves to whether the host took the new text. */
	onUpdate: (prompt: UserMessage, text: string) => Promise<boolean>;
}

export function QueuedPromptRow({
	prompt,
	actionable,
	onSteer,
	onRemove,
	onUpdate,
}: QueuedPromptRowProps) {
	const { t } = useLingui();
	const [draft, setDraft] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const { text, label, fileCount, lines } = describePrompt(prompt);

	const save = async () => {
		if (draft === null || saving) return;
		if (draft.trim() !== text) {
			setSaving(true);
			const saved = await onUpdate(prompt, draft);
			setSaving(false);
			if (!saved) return;
		}
		setDraft(null);
	};

	if (draft !== null && actionable) {
		return (
			<View className="gap-2 py-2.5">
				<Textarea
					accessibilityLabel={t({ message: "Edit queued message" })}
					autoFocus
					className="max-h-48"
					editable={!saving}
					onChangeText={setDraft}
					value={draft}
				/>
				<View className="flex-row justify-end gap-2">
					<Button
						disabled={saving}
						onPress={() => setDraft(null)}
						size="sm"
						variant="ghost"
					>
						<Text>
							<Trans>Cancel</Trans>
						</Text>
					</Button>
					<Button
						disabled={saving || draft.trim() === ""}
						onPress={() => void save()}
						size="sm"
					>
						<Text>
							<Trans>Save</Trans>
						</Text>
					</Button>
				</View>
			</View>
		);
	}

	return (
		<View className="gap-1.5 py-2.5">
			<Text className="text-foreground text-[15px]" numberOfLines={3}>
				{label}
			</Text>
			<View className="flex-row flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
				<View className="mr-auto flex-row flex-wrap items-center gap-2">
					{fileCount > 0 ? (
						<View className="flex-row items-center gap-1">
							<Icon as={Paperclip} className="text-muted-foreground size-3.5" />
							<Text className="text-muted-foreground text-[13px]">
								<Plural value={fileCount} one="# file" other="# files" />
							</Text>
						</View>
					) : null}
					{lines > 0 ? (
						<Text className="text-muted-foreground text-[13px]">
							<Plural value={lines} one="# line" other="# lines" />
						</Text>
					) : null}
				</View>
				{actionable ? (
					<View className="max-w-full flex-row items-center gap-3">
						<Pressable
							accessibilityLabel={t({ message: "Edit queued message" })}
							accessibilityRole="button"
							className="size-8 items-center justify-center active:opacity-60"
							hitSlop={4}
							onPress={() => setDraft(text)}
						>
							<Icon as={Pencil} className="text-muted-foreground size-4" />
						</Pressable>
						<Pressable
							accessibilityLabel={t({ message: "Delete" })}
							accessibilityRole="button"
							className="size-8 items-center justify-center active:opacity-60"
							hitSlop={4}
							onPress={() => onRemove(prompt.id)}
						>
							<Icon as={Trash2} className="text-muted-foreground size-4" />
						</Pressable>
						<Pressable
							accessibilityHint={t({
								message: "Stops the agent and sends this now",
							})}
							accessibilityRole="button"
							className="shrink rounded-full bg-white px-3 py-1.5 active:opacity-70"
							onPress={() => onSteer(prompt.id)}
						>
							<Text className="text-[13px] font-medium text-black">
								<Trans>Send now</Trans>
							</Text>
						</Pressable>
					</View>
				) : null}
			</View>
		</View>
	);
}
