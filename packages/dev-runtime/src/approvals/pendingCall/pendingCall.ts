/** A call the Dev asked the owner about; the session keeps it until the owner answers. */
export interface PendingCall {
	toolCallId: string;
	toolName: string;
	app: string;
	args: Record<string, unknown>;
	askedAt: string;
}

export interface OwnerAnswer {
	toolCallId: string;
	decision: "approve" | "refuse";
}

export type PendingCallOutcome =
	| {
			kind: "run";
			toolCallId: string;
			toolName: string;
			app: string;
			args: Record<string, unknown>;
	  }
	| { kind: "refuse"; toolCallId: string; text: string }
	| { kind: "none" };

export function askOwner(
	call: Omit<PendingCall, "askedAt">,
	now: Date,
): PendingCall {
	return { ...call, askedAt: now.toISOString() };
}

export const refusalText = (toolName: string) =>
	`The owner refused the ${toolName} call. It did not run. Do not call it again unless the owner asks.`;

/** The session keeps `pending`; an answer for another call, or a second answer, does nothing. */
export function answerPendingCall(
	pending: PendingCall | null,
	answer: OwnerAnswer,
): { outcome: PendingCallOutcome; pending: PendingCall | null } {
	if (!pending || pending.toolCallId !== answer.toolCallId) {
		return { outcome: { kind: "none" }, pending };
	}
	if (answer.decision === "refuse") {
		return {
			outcome: {
				kind: "refuse",
				toolCallId: pending.toolCallId,
				text: refusalText(pending.toolName),
			},
			pending: null,
		};
	}
	return {
		outcome: {
			kind: "run",
			toolCallId: pending.toolCallId,
			toolName: pending.toolName,
			app: pending.app,
			args: pending.args,
		},
		pending: null,
	};
}
