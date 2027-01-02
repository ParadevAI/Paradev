import { useLingui } from "@lingui/react/macro";
import type { ApprovalOutcome } from "@superset/chat/core";

export function useOutcomeLabel(): (outcome: ApprovalOutcome) => string {
	const { t } = useLingui();
	return (outcome) => {
		switch (outcome.kind) {
			case "allowed":
				return t({ message: "Allowed" });
			case "allowed_for_session":
				return t({ message: "Allowed for session" });
			case "answered":
				return t({ message: "Answered" });
			case "canceled":
				return t({ message: "Canceled" });
			case "declined":
				return t({ message: "Declined" });
			case "denied":
				return t({ message: "Denied" });
			case "expired":
				return t({ message: "Expired" });
			case "opened":
				return t({ message: "Opened" });
			case "skipped":
				return t({ message: "Skipped" });
			case "option":
				return outcome.label;
		}
	};
}
