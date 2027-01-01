import {
	composerApprovals,
	type PromptSteer,
	promptSteer,
} from "@superset/chat/core";
import type {
	ApprovalRequest,
	Decision,
	PromptSwitch,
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
		startWith?: PromptSwitch,
	) => unknown;
	/** A steer the user did not ask for by hand never cancels the turn. */
	softSteer: boolean;
}) {
	return useCallback(
		(
			content: UserContent[],
			{
				steer,
				draft,
				startWith,
			}: { steer: boolean; draft: ComposerDraft; startWith?: PromptSwitch },
		) => {
			onUserPrompt?.();
			if (holdPrompt) {
				// Held prompts keep only their content, so this one would lose its mode.
				return startWith ? onAnswerFailed(draft) : holdPrompt(content);
			}
			// The running turn began under other settings, so this waits for its own.
			if (startWith) return sendPrompt(content, undefined, draft, startWith);
			const { answer, blocking } = composerApprovals(
				loaded ? approvals : [],
				content,
			);
			if (answer) {
				return respondToApproval(answer.id, answer.decision).catch(() =>
					onAnswerFailed(draft),
				);
			}
			for (const approval of blocking) {
				void respondToApproval(approval.id, { type: "cancel" });
			}
			return sendPrompt(
				content,
				promptSteer({
					runningTurnId,
					hasPendingApproval: blocking.length > 0,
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
