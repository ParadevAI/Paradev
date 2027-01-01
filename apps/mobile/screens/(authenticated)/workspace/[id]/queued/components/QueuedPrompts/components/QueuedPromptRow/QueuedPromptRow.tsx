import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { UserMessage } from "@superset/chat/protocol";
import { Paperclip, Pencil, Trash2 } from "lucide-react-native";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Keyboard, Pressable, View, type ViewInstance } from "react-native";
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
	onEditingChange: (prompt: UserMessage, isEditing: boolean) => void;
	/** The editor changed size, or the keyboard opened over it. */
	onEditorLayout: (editor: ViewInstance) => void;
}

export function QueuedPromptRow({
	prompt,
	actionable,
	onSteer,
	onRemove,
	onUpdate,
	onEditingChange,
	onEditorLayout,
}: QueuedPromptRowProps) {
	const { t } = useLingui();
	const [draft, setDraft] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const editorRef = useRef<ViewInstance>(null);
	const isEditing = draft !== null;

	const showEditor = () => {
		if (editorRef.current) onEditorLayout(editorRef.current);
	};
	const onKeyboardShown = useEffectEvent(showEditor);
	useEffect(() => {
		if (!isEditing) return;
		const shown = Keyboard.addListener("keyboardDidShow", () =>
			onKeyboardShown(),
		);
		return () => shown.remove();
	}, [isEditing]);

	const { text, label, fileCount: count, lines } = describePrompt(prompt);

	const startEdit = () => {
		setDraft(text);
		onEditingChange(prompt, true);
	};
	const endEdit = () => {
		setDraft(null);
		onEditingChange(prompt, false);
	};
	const save = async () => {
		if (draft === null || saving) return;
		if (draft.trim() !== text) {
			setSaving(true);
			const saved = await onUpdate(prompt, draft);
			setSaving(false);
			if (!saved) return;
		}
		endEdit();
	};

	if (draft !== null) {
		return (
			<View className="gap-2 py-2.5" onLayout={showEditor} ref={editorRef}>
				<Textarea
					accessibilityLabel={t({ message: "Edit queued message" })}
					autoFocus
					className="max-h-48"
					editable={!saving}
					onChangeText={setDraft}
					value={draft}
				/>
				<View className="flex-row flex-wrap justify-end gap-2">
					<Button
						className="h-auto min-h-9 sm:h-auto"
						disabled={saving}
						onPress={endEdit}
						size="sm"
						variant="ghost"
					>
						<Text>
							<Trans>Cancel</Trans>
						</Text>
					</Button>
					<Button
						className="h-auto min-h-9 sm:h-auto"
						disabled={saving || !actionable || draft.trim() === ""}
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
					{count > 0 ? (
						<View className="flex-row items-center gap-1">
							<Icon as={Paperclip} className="text-muted-foreground size-3.5" />
							<Text className="text-muted-foreground text-[13px]">
								<Plural value={count} one="# file" other="# files" />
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
							onPress={startEdit}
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
							className="shrink rounded-2xl bg-white px-3 py-1.5 active:opacity-70"
							onPress={() => onSteer(prompt.id)}
						>
							<Text className="text-center text-[13px] font-medium text-black">
								<Trans>Send now</Trans>
							</Text>
						</Pressable>
					</View>
				) : null}
			</View>
		</View>
	);
}
