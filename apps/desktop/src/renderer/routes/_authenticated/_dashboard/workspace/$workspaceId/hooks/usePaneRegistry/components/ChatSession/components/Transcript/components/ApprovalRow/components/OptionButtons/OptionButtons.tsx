import { approvalChoices } from "@superset/chat/core";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";
import { useChoiceLabel } from "../../hooks/useChoiceLabel";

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
	item: ApprovalRequest;
	onRespond: (approvalId: string, decision: Decision) => void;
}) {
	const labelFor = useChoiceLabel();
	return (
		<div className="flex flex-wrap items-center justify-end gap-2">
			{approvalChoices(item, { command }).map((choice) => {
				const { decision, key, option, primary } = choice;
				const label = labelFor(choice);
				const quiet = command && option?.kind === "reject_once";
				return (
					<Button
						key={key}
						className="min-w-0 max-w-full"
						onClick={() => onRespond(item.id, decision)}
						size="sm"
						title={option && label}
						variant={primary ? "default" : quiet ? "ghost" : "outline"}
					>
						<span className="min-w-0 truncate">{label}</span>
					</Button>
				);
			})}
		</div>
	);
}
