import { useLingui } from "@lingui/react/macro";
import {
	type ApprovalChoice,
	type ApprovalOption,
	approvalChoices,
} from "@superset/chat/core";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";

/**
 * Every choice sits together on the right, deny first and quiet; the
 * narrowest grant is the primary, so the default-looking button is the one
 * that gives away the least. When no option grants that little, none looks
 * like the default.
 */
export function OptionButtons({
	command = false,
	item,
	onRespond,
}: {
	command?: boolean;
	item: ApprovalRequest & { options: ApprovalOption[] };
	onRespond: (approvalId: string, decision: Decision) => void;
}) {
	const { t } = useLingui();
	const labelFor = ({ option, wording }: ApprovalChoice) => {
		if (wording === "deny") return t({ message: "Deny" });
		if (wording === "run_once") return t({ message: "Run once" });
		return option.label;
	};
	return (
		<div className="flex flex-wrap items-center justify-end gap-2">
			{approvalChoices(item.options, { command }).map((choice) => {
				const { option, primary } = choice;
				const label = labelFor(choice);
				const quiet = command && option.kind === "reject_once";
				return (
					<Button
						key={option.optionId}
						className="min-w-0 max-w-full"
						onClick={() =>
							onRespond(item.id, { type: "option", optionId: option.optionId })
						}
						size="sm"
						title={label}
						variant={primary ? "default" : quiet ? "ghost" : "outline"}
					>
						<span className="min-w-0 truncate">{label}</span>
					</Button>
				);
			})}
		</div>
	);
}
