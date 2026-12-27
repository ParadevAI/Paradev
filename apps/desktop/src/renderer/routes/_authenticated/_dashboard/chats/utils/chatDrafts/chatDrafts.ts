import type { ComposerDraft } from "@superset/chat-ui/PromptInput";

/** What each chat's composer held when it was left, until the app closes. */
const drafts = new Map<string, ComposerDraft>();

export const chatDraft = (chatId: string) => drafts.get(chatId) ?? null;

export function keepChatDraft(chatId: string, draft: ComposerDraft | null) {
	if (draft) drafts.set(chatId, draft);
	else drafts.delete(chatId);
}
