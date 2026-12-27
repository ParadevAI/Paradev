import type { ApprovalRequest, SessionState } from "@superset/chat/protocol";

export function dictationSendTarget({
	draftKey,
	session,
	loaded,
	held,
	steer,
	runningTurnId,
	approvals,
}: {
	draftKey: string;
	session?: SessionState | null;
	loaded: boolean;
	held: boolean;
	steer: boolean;
	runningTurnId: string | null;
	approvals: readonly Pick<ApprovalRequest, "id" | "parentItemId">[];
}) {
	return JSON.stringify([
		draftKey,
		session?.modeId,
		session?.configOptions?.map(({ id, currentValue }) => [id, currentValue]),
		loaded,
		held,
		steer,
		steer ? runningTurnId : null,
		approvals.filter((request) => !request.parentItemId).map(({ id }) => id),
	]);
}
