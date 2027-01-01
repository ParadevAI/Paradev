import { useLingui } from "@lingui/react/macro";
import type { ApprovalChoice } from "@superset/chat/core";

export function useChoiceLabel(): (choice: ApprovalChoice) => string {
	const { t } = useLingui();
	return (choice) => {
		switch (choice.wording) {
			case "allow":
				return t({ message: "Allow" });
			case "allow_for_session":
				return t({ message: "Allow for session" });
			case "decline":
				return t({ message: "Decline" });
			case "deny":
				return t({ message: "Deny" });
			case "open_link":
				return t({ message: "Open link" });
			case "run_once":
				return t({ message: "Run once" });
			case undefined:
				return choice.option.label;
		}
	};
}
