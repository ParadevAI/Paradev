import { useLingui } from "@lingui/react/macro";
import { editedPromptContent, removeQueuedPrompts } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useCallback } from "react";
import type { DrawerQueue } from "../../types";

export function useQueueActions(promptQueue: DrawerQueue | undefined) {
	const { t } = useLingui();

	const runQueueAction = useCallback(
		async (action: () => Promise<void>) => {
			try {
				await action();
				return true;
			} catch (error) {
				toast.error(t({ message: "Couldn't update the queue" }), {
					description: errorMessage(error, t({ message: "Unknown error" })),
				});
				return false;
			}
		},
		[t],
	);

	const updateQueued = useCallback(
		async (prompt: UserMessage, text: string) => {
			if (!promptQueue) return;
			await runQueueAction(() =>
				promptQueue.update(
					prompt.id,
					editedPromptContent(prompt.content, text),
				),
			);
		},
		[promptQueue, runQueueAction],
	);

	const clearQueued = useCallback(async () => {
		if (!promptQueue) return;
		await runQueueAction(() =>
			removeQueuedPrompts(promptQueue.prompts, promptQueue.remove),
		);
	}, [promptQueue, runQueueAction]);

	return {
		onClear: () => void clearQueued(),
		onUpdate: (prompt: UserMessage, text: string) =>
			void updateQueued(prompt, text),
		onRemove: (id: string) => {
			if (promptQueue) void runQueueAction(() => promptQueue.remove(id));
		},
		onResume: () => {
			if (promptQueue) void runQueueAction(promptQueue.resume);
		},
		onSteer: (id: string) => {
			if (promptQueue) void runQueueAction(() => promptQueue.steer(id));
		},
	};
}
