import type { PromptInputAttachmentItem } from "@/components/ai-elements/prompt-input";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";

/**
 * The attachments a send can use: each one as the tray holds it once none is
 * `preparing`. One that left the tray meanwhile is left out.
 */
export function waitForPrepared(
	draftKey: string,
	attachments: PromptInputAttachmentItem[],
): Promise<PromptInputAttachmentItem[]> {
	if (!attachments.some((item) => item.preparing)) {
		return Promise.resolve(attachments);
	}
	const prepared = () => {
		const held =
			useComposerDraftsStore.getState().draftsByKey[draftKey]?.attachments ??
			[];
		const current = attachments.flatMap(
			(item) => held.find((now) => now.id === item.id) ?? [],
		);
		return current.some((item) => item.preparing) ? null : current;
	};

	return new Promise((resolve) => {
		const now = prepared();
		if (now) return resolve(now);
		const unsubscribe = useComposerDraftsStore.subscribe(() => {
			const next = prepared();
			if (!next) return;
			unsubscribe();
			resolve(next);
		});
	});
}
