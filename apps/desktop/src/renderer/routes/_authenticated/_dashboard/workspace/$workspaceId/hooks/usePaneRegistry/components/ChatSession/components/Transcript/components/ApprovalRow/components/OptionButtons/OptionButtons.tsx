import { useLingui } from "@lingui/react/macro";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";
import { type ApprovalOption, optionRole } from "../../utils/optionRole";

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
	function labelFor(option: ApprovalOption) {
		if (command && option.kind === "reject_once" && option.label === "No")
			return t({ message: "Deny" });
		if (command && option.kind === "allow_once" && option.label === "Yes")
			return t({ message: "Run once" });
		return option.label;
	}
	const roles = item.options.map((option) => ({
		label: labelFor(option),
		option,
		role: optionRole(option),
	}));
	const rejects = roles.filter(({ role }) => role === "reject");
	const allows = roles.filter(({ role }) => role !== "reject");
	const primaryId = allows.find(({ role }) => role === "allow_once")?.option
		.optionId;
	const respond = (option: ApprovalOption) =>
		onRespond(item.id, { type: "option", optionId: option.optionId });
	return (
		<div className="flex flex-wrap items-center justify-end gap-2">
			{rejects.map(({ option, label }) => (
				<Button
					key={option.optionId}
					className="min-w-0 max-w-full"
					onClick={() => respond(option)}
					size="sm"
					title={label}
					variant={
						command && option.kind === "reject_once" ? "ghost" : "outline"
					}
				>
					<span className="min-w-0 truncate">{label}</span>
				</Button>
			))}
			{allows.map(({ option, label }) => (
				<Button
					key={option.optionId}
					className="min-w-0 max-w-full"
					onClick={() => respond(option)}
					size="sm"
					title={label}
					variant={option.optionId === primaryId ? "default" : "outline"}
				>
					<span className="min-w-0 truncate">{label}</span>
				</Button>
			))}
		</div>
	);
}
