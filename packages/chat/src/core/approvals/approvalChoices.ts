import type { ApprovalRequest, Decision } from "../../protocol/items";
import { isWebUrl } from "./isWebUrl";
import { type ApprovalOption, optionRole } from "./optionRole";

export type ChoiceWording =
	| "allow"
	| "allow_for_session"
	| "decline"
	| "deny"
	| "open_link"
	| "run_once";

export type ApprovalChoice = {
	key: string;
	decision: Decision;
	/** The narrowest grant. No choice has it when no option grants that little. */
	primary: boolean;
	disabled?: boolean;
} & (
	| { wording: ChoiceWording; option?: ApprovalOption }
	/** The agent's own label stands. */
	| { wording?: undefined; option: ApprovalOption }
);

/** A bare "Yes" or "No" says too little about a command. */
function commandWording({
	kind,
	label,
}: ApprovalOption): ChoiceWording | undefined {
	if (kind === "reject_once" && label === "No") return "deny";
	if (kind === "allow_once" && label === "Yes") return "run_once";
	return undefined;
}

export function linkChoices(url: string): ApprovalChoice[] {
	return [
		{
			key: "decline",
			decision: { type: "decline" },
			primary: false,
			wording: "decline",
		},
		{
			key: "accept",
			decision: { type: "accept" },
			primary: true,
			disabled: !isWebUrl(url),
			wording: "open_link",
		},
	];
}

function defaultChoices(command: boolean): ApprovalChoice[] {
	return [
		{
			key: "decline",
			decision: { type: "decline" },
			primary: false,
			wording: "deny",
		},
		{
			key: "accept_for_session",
			decision: { type: "accept_for_session" },
			primary: false,
			wording: "allow_for_session",
		},
		{
			key: "accept",
			decision: { type: "accept" },
			primary: true,
			wording: command ? "run_once" : "allow",
		},
	];
}

function optionChoices(
	options: readonly ApprovalOption[],
	command: boolean,
): ApprovalChoice[] {
	const roles = options.map((option) => ({ option, role: optionRole(option) }));
	const primary = roles.find(({ role }) => role === "allow_once");
	return [
		...roles.filter(({ role }) => role === "reject"),
		...roles.filter(({ role }) => role !== "reject"),
	].map((entry) => ({
		key: entry.option.optionId,
		decision: { type: "option", optionId: entry.option.optionId },
		primary: entry === primary,
		option: entry.option,
		wording: command ? commandWording(entry.option) : undefined,
	}));
}

export function approvalChoices(
	{ link, options }: Pick<ApprovalRequest, "link" | "options">,
	{ command }: { command: boolean },
): ApprovalChoice[] {
	if (link) return linkChoices(link.url);
	return options?.length
		? optionChoices(options, command)
		: defaultChoices(command);
}
