import { Trans } from "@lingui/react/macro";
import type { UserMessage } from "@superset/chat/protocol";
import { Pressable, View, type ViewInstance } from "react-native";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { QueuedPromptRow } from "./components/QueuedPromptRow";

interface QueuedPromptsProps {
	prompts: UserMessage[];
	paused: boolean;
	pausedByShutdown?: boolean;
	pausedByRecovery?: boolean;
	pausedByLimit?: boolean;
	actionable: boolean;
	onSteer: (itemId: string) => void;
	onRemove: (itemId: string) => void;
	onUpdate: (prompt: UserMessage, text: string) => Promise<boolean>;
	onEditingChange: (prompt: UserMessage, isEditing: boolean) => void;
	onEditorLayout: (editor: ViewInstance) => void;
	onClear?: () => void;
	onResume: () => void;
}

export function QueuedPrompts({
	prompts,
	paused,
	pausedByShutdown = false,
	pausedByRecovery = false,
	pausedByLimit = false,
	actionable,
	onSteer,
	onRemove,
	onUpdate,
	onEditingChange,
	onEditorLayout,
	onClear,
	onResume,
}: QueuedPromptsProps) {
	return (
		<View className="gap-1">
			{paused ? (
				<View className="mb-2 flex-row flex-wrap items-center gap-3 rounded-2xl bg-white/5 px-3.5 py-3">
					<Text className="text-muted-foreground min-w-48 flex-1 text-[13px]">
						{pausedByLimit ? (
							<Trans>Queue paused by the usage limit</Trans>
						) : pausedByRecovery ? (
							<Trans>Queue paused</Trans>
						) : pausedByShutdown ? (
							<Trans>Queue paused when Paradev closed</Trans>
						) : (
							<Trans>Queue paused because you interrupted</Trans>
						)}
					</Text>
					{actionable ? (
						<Pressable
							accessibilityRole="button"
							className="ml-auto rounded-full bg-white/10 px-3 py-1.5 active:opacity-70"
							onPress={onResume}
						>
							<Text className="text-foreground text-[13px] font-medium">
								<Trans>Resume</Trans>
							</Text>
						</Pressable>
					) : null}
				</View>
			) : null}
			{prompts.map((prompt) => (
				<QueuedPromptRow
					actionable={actionable}
					key={prompt.id}
					onEditingChange={onEditingChange}
					onEditorLayout={onEditorLayout}
					onRemove={onRemove}
					onSteer={onSteer}
					onUpdate={onUpdate}
					prompt={prompt}
				/>
			))}
			{actionable && onClear && prompts.length > 0 ? (
				<Button
					className="mt-2 h-auto min-h-9 self-center sm:h-auto"
					onPress={onClear}
					size="sm"
					variant="ghost"
				>
					<Text className="text-destructive">
						<Trans>Clear all</Trans>
					</Text>
				</Button>
			) : null}
		</View>
	);
}
