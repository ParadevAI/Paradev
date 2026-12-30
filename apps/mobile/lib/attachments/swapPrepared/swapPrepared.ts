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
 * Swaps an attachment already in the tray for what `prepare` makes of it.
 *
 * The attachment holds an upload entry while it waits. The composer reads
 * that as an upload in flight and keeps Send disabled, so a message cannot
 * leave with the bytes as they were picked.
 */
export async function swapPrepared(
	draftKey: string,
	held: PromptInputAttachmentItem,
	prepare: () => Promise<PromptInputAttachmentInput | null>,
	discard: (uri: string) => void,
): Promise<PreparedAttachment> {
	const store = useComposerDraftsStore.getState();
	store.beginUpload(draftKey, held.id);
	const prepared = await prepare().catch(() => null);

	const stillHeld = useComposerDraftsStore
		.getState()
		.draftsByKey[draftKey]?.attachments.some((item) => item.id === held.id);
	if (!stillHeld) {
		if (prepared && prepared.uri !== held.uri) discard(prepared.uri);
		return { status: "removed" };
	}
	if (!prepared) {
		store.removeAttachment(draftKey, held.id);
		return { status: "unreadable" };
	}
	const item = { ...prepared, id: held.id };
	store.replaceAttachment(draftKey, item);
	return { status: "ready", item };
}
