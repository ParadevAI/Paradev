import type { ComposerDraft } from "@superset/chat-ui/PromptInput";

/** What the composer of each chat, thread or task held when it was left, until the app closes. */
const drafts = new Map<string, ComposerDraft>();

export const chatDraft = (key: string) => drafts.get(key) ?? null;

export function keepChatDraft(key: string, draft: ComposerDraft | null) {
	if (draft) drafts.set(key, draft);
	else drafts.delete(key);
}

/** A new thread got its real id: what was typed since goes with it. */
export function moveChatDraft(from: string, to: string) {
	keepChatDraft(to, chatDraft(from));
	keepChatDraft(from, null);
}
