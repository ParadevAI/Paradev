import type { PendingPrompt } from "../../pendingPromptsStore";
import { inSentOrder } from "../inSentOrder";

export interface SavedPrompts {
	/** The user who sent them. Another user's prompts are not restored. */
	ownerId?: string;
	bySession?: Record<string, PendingPrompt[]>;
	withScreen?: Record<string, PendingPrompt[]>;
	/** Chats the background sender found blocked. Only a screen sends for them. */
	blocked?: string[];
}

/**
 * The queue after a new start of the app. No screen is left from the last
 * run, so the prompts its screens had go first, then the ones that waited,
 * then the ones queued since this start.
 */
export function restorePrompts(
	saved: SavedPrompts | undefined,
	current: Record<string, PendingPrompt[]>,
): Record<string, PendingPrompt[]> {
	const restored: Record<string, PendingPrompt[]> = {};
	const sessionIds = new Set([
		...Object.keys(saved?.withScreen ?? {}),
		...Object.keys(saved?.bySession ?? {}),
		...Object.keys(current),
	]);
	const fromLastRun = (prompt: PendingPrompt): PendingPrompt => ({
		...prompt,
		fromLastRun: true,
	});
	for (const sessionId of sessionIds) {
		const seen = new Set<string>();
		const prompts = [
			...(saved?.withScreen?.[sessionId] ?? []).map(fromLastRun),
			...(saved?.bySession?.[sessionId] ?? []).map(fromLastRun),
			...(current[sessionId] ?? []),
		].filter((prompt) => {
			if (seen.has(prompt.commandId)) return false;
			seen.add(prompt.commandId);
			return true;
		});
		if (prompts.length > 0) restored[sessionId] = inSentOrder(prompts);
	}
	return restored;
}
