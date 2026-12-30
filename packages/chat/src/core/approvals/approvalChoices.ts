import { type ApprovalOption, type OptionRole, optionRole } from "./optionRole";

export type ApprovalChoice = {
	option: ApprovalOption;
	role: OptionRole;
	/** The narrowest grant. No choice has it when no option grants that little. */
	primary: boolean;
	/** Replaces a bare "Yes" or "No", which says too little about a command. */
	wording?: "deny" | "run_once";
};

function commandWording({
	kind,
	label,
}: ApprovalOption): ApprovalChoice["wording"] {
	if (kind === "reject_once" && label === "No") return "deny";
	if (kind === "allow_once" && label === "Yes") return "run_once";
	return undefined;
}

export function approvalChoices(
	options: readonly ApprovalOption[],
	{ command }: { command: boolean },
): ApprovalChoice[] {
	const roles = options.map((option) => ({ option, role: optionRole(option) }));
	const primary = roles.find(({ role }) => role === "allow_once");
	return [
		...roles.filter(({ role }) => role === "reject"),
		...roles.filter(({ role }) => role !== "reject"),
	].map((entry) => ({
		...entry,
		primary: entry === primary,
		wording: command ? commandWording(entry.option) : undefined,
	}));
}
