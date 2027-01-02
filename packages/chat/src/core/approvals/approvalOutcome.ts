import type { ApprovalRequest } from "../../protocol/items";

export type ApprovalOutcome =
	| {
			kind:
				| "allowed"
				| "allowed_for_session"
				| "answered"
				| "canceled"
				| "declined"
				| "denied"
				| "expired"
				| "opened"
				| "skipped";
	  }
	| { kind: "option"; label: string };

export function approvalOutcome({
	decision,
	form,
	link,
	options,
	status,
}: Pick<
	ApprovalRequest,
	"decision" | "form" | "link" | "options" | "status"
>): ApprovalOutcome {
	if (status === "stale") return { kind: "expired" };
	if (form) return { kind: decision?.type === "form" ? "answered" : "skipped" };
	if (decision?.type === "cancel") return { kind: "canceled" };
	if (link)
		return { kind: decision?.type === "decline" ? "declined" : "opened" };
	switch (decision?.type) {
		case "accept":
			return { kind: "allowed" };
		case "accept_for_session":
			return { kind: "allowed_for_session" };
		case "decline":
			return { kind: "denied" };
		case "option":
			return {
				kind: "option",
				label:
					options?.find(({ optionId }) => optionId === decision.optionId)
						?.label ?? decision.optionId,
			};
		default:
			return { kind: "answered" };
	}
}
