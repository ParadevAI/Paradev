import type {
	PromptInputAttachmentInput,
	PromptInputAttachmentItem,
} from "@/components/ai-elements/prompt-input";
import { useComposerDraftsStore } from "@/screens/(authenticated)/stores/composerDraftsStore";

export type PreparedAttachment =
	| { status: "ready"; item: PromptInputAttachmentItem }
	| { status: "unreadable" }
	| { status: "removed" };

/**
 * Swaps a `preparing` attachment in the tray for what `prepare` makes of it.
 * Discards each of the two files that the tray does not keep.
 */
export async function swapPrepared(
	draftKey: string,
	held: PromptInputAttachmentItem,
	prepare: () => Promise<PromptInputAttachmentInput | null>,
	discard: (uri: string) => void,
): Promise<PreparedAttachment> {
	const prepared = await Promise.resolve()
		.then(prepare)
		.catch(() => null);
	const store = useComposerDraftsStore.getState();
	const stillHeld = store.draftsByKey[draftKey]?.attachments.some(
		(item) => item.id === held.id,
	);
	const kept = stillHeld ? prepared : null;
	for (const uri of new Set([held.uri, prepared?.uri])) {
		if (uri && uri !== kept?.uri) discard(uri);
	}

	if (!stillHeld) return { status: "removed" };
	if (!kept) {
		store.removeAttachment(draftKey, held.id);
		return { status: "unreadable" };
	}
	const item = { ...kept, id: held.id };
	store.replaceAttachment(draftKey, item);
	return { status: "ready", item };
}
