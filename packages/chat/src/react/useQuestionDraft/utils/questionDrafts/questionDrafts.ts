import type { FormValues } from "../../../../core";

export interface QuestionDraft {
	values: FormValues;
	pageIndex: number;
}

const MAX_DRAFT_SESSIONS = 20;

const drafts = new Map<string, Map<string, QuestionDraft>>();
const listeners = new Set<() => void>();

function notify(): void {
	for (const listener of listeners) listener();
}

export function subscribeQuestionDrafts(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function questionDraft(
	sessionId: string,
	itemId: string,
): QuestionDraft | undefined {
	return drafts.get(sessionId)?.get(itemId);
}

export function saveQuestionDraft(
	sessionId: string,
	itemId: string,
	draft: QuestionDraft,
): void {
	const items = drafts.get(sessionId) ?? new Map<string, QuestionDraft>();
	drafts.delete(sessionId);
	drafts.set(sessionId, items);
	items.set(itemId, draft);
	for (const oldest of drafts.keys()) {
		if (drafts.size <= MAX_DRAFT_SESSIONS) break;
		drafts.delete(oldest);
	}
	notify();
}

export function clearQuestionDraft(sessionId: string, itemId: string): void {
	const items = drafts.get(sessionId);
	if (!items?.delete(itemId)) return;
	if (items.size === 0) drafts.delete(sessionId);
	notify();
}

export function forgetQuestionDrafts(sessionId: string): void {
	if (drafts.delete(sessionId)) notify();
}
