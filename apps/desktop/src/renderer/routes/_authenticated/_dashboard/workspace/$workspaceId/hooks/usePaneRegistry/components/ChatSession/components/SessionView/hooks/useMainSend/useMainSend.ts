import {
	composerAnswer,
	isBlockingApproval,
	type PromptSteer,
	promptSteer,
} from "@superset/chat/core";
import type {
	ApprovalRequest,
	Decision,
	UserContent,
} from "@superset/chat/protocol";
import type { ComposerDraft } from "@superset/chat-ui/PromptInput";
import { useCallback } from "react";

export function useMainSend({
	approvals,
	holdPrompt,
	loaded,
	onAnswerFailed,
	onUserPrompt,
	respondToApproval,
	runningTurnId,
	sendPrompt,
	softSteer,
}: {
	approvals: readonly ApprovalRequest[];
	holdPrompt: ((content: UserContent[]) => void) | undefined;
	loaded: boolean;
	onAnswerFailed: (draft: ComposerDraft) => void;
	onUserPrompt?: () => void;
	respondToApproval: (
		approvalId: string,
		decision: Decision,
	) => Promise<unknown>;
	runningTurnId: string | null;
	sendPrompt: (
		content: UserContent[],
		options: PromptSteer | undefined,
		draft: ComposerDraft,
	) => unknown;
	/** A steer the user did not ask for by hand never cancels the turn. */
	softSteer: boolean;
}) {
	return useCallback(
		(
			content: UserContent[],
			{ steer, draft }: { steer: boolean; draft: ComposerDraft },
		) => {
			onUserPrompt?.();
			if (holdPrompt) return holdPrompt(content);
			const pending = loaded
				? approvals.filter(
						(approval) =>
							!approval.parentItemId && isBlockingApproval(approval),
					)
				: [];
			const [question] = pending;
			const answer =
				pending.length === 1 && question
					? composerAnswer(question, content)
					: null;
			if (question && answer) {
				return respondToApproval(question.id, answer).catch(() =>
					onAnswerFailed(draft),
				);
			}
			for (const approval of pending) {
				void respondToApproval(approval.id, { type: "cancel" });
			}
			return sendPrompt(
				content,
				promptSteer({
					runningTurnId,
					hasPendingApproval: pending.length > 0,
					steer,
					softDefault: softSteer,
				}),
				draft,
			);
		},
		[
			holdPrompt,
			loaded,
			approvals,
			onAnswerFailed,
			onUserPrompt,
			respondToApproval,
			sendPrompt,
			runningTurnId,
			softSteer,
		],
	);
}
