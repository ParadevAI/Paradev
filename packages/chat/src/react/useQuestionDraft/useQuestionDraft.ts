import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { FormValues } from "../../core";
import {
	clearQuestionDraft,
	type QuestionDraft,
	questionDraft,
	saveQuestionDraft,
	subscribeQuestionDrafts,
} from "./utils/questionDrafts";

const EMPTY_DRAFT: QuestionDraft = { values: {}, pageIndex: 0 };

/**
 * Answers to a pending question card, kept per chat session so they outlive
 * the card when its chat unmounts. Without a session id they stay local.
 */
export function useQuestionDraft(
	sessionId: string | undefined,
	itemId: string,
	pending: boolean,
) {
	const [local, setLocal] = useState(EMPTY_DRAFT);
	const stored = useSyncExternalStore(subscribeQuestionDrafts, () =>
		sessionId ? questionDraft(sessionId, itemId) : undefined,
	);
	const draft = sessionId ? (stored ?? EMPTY_DRAFT) : local;

	const update = useCallback(
		(change: (draft: QuestionDraft) => QuestionDraft) => {
			if (!sessionId) {
				setLocal(change);
				return;
			}
			saveQuestionDraft(
				sessionId,
				itemId,
				change(questionDraft(sessionId, itemId) ?? EMPTY_DRAFT),
			);
		},
		[sessionId, itemId],
	);

	const setValues = useCallback(
		(change: (values: FormValues) => FormValues) =>
			update((current) => ({ ...current, values: change(current.values) })),
		[update],
	);

	const setPageIndex = useCallback(
		(pageIndex: number) => update((current) => ({ ...current, pageIndex })),
		[update],
	);

	useEffect(() => {
		if (!pending && sessionId) clearQuestionDraft(sessionId, itemId);
	}, [sessionId, itemId, pending]);

	return {
		values: draft.values,
		pageIndex: draft.pageIndex,
		setValues,
		setPageIndex,
	};
}
