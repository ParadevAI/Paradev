import type { ApprovalRequest, Decision } from "@superset/chat/protocol";

export type ApprovalOption = NonNullable<ApprovalRequest["options"]>[number];
type ApprovalOptionKind = NonNullable<ApprovalOption["kind"]>;
type BareDecision = Extract<
	Decision["type"],
	"accept" | "accept_for_session" | "decline"
>;

const APPROVAL_OPTION_KINDS = new Set<string>([
	"allow_once",
	"allow_always",
	"reject_once",
	"reject_always",
] satisfies ApprovalOptionKind[]);

const SESSION_ID =
	/^(allow|accept|approve)[-_]?(permissions[-_]?)?(for[-_]?)?session$/i;

const WHOLE_ID_KINDS: [RegExp, ApprovalOptionKind][] = [
	[/^(allow|accept|approve|proceed|yes)([-_]?once)?$/i, "allow_once"],
	[SESSION_ID, "allow_always"],
	[/^(reject|deny|decline|no)([-_]?once)?$/i, "reject_once"],
];

export function isApprovalOptionKind(
	kind: string | undefined,
): kind is ApprovalOptionKind {
	return kind !== undefined && APPROVAL_OPTION_KINDS.has(kind);
}

export function kindFromLabel(label: string): ApprovalOptionKind | undefined {
	if (/^(deny|reject|no)\b/i.test(label)) return "reject_once";
	if (/^allow( once)?$/i.test(label)) return "allow_once";
	if (!/^(always )?allow\b/i.test(label)) return undefined;
	return /\b(always|session|all|forever)\b/i.test(label)
		? "allow_always"
		: undefined;
}

function kindOf(option: ApprovalOption): ApprovalOptionKind | undefined {
	return (
		option.kind ?? WHOLE_ID_KINDS.find(([id]) => id.test(option.optionId))?.[1]
	);
}

function soleOption(
	options: readonly ApprovalOption[],
): ApprovalOption | undefined {
	return options.length === 1 ? options[0] : undefined;
}

export function pickApprovalOption(
	options: readonly ApprovalOption[],
	decision: BareDecision,
): ApprovalOption | undefined {
	const ofKind = (kind: ApprovalOptionKind) =>
		options.filter((option) => kindOf(option) === kind);
	if (decision === "decline") return ofKind("reject_once")[0];
	// Some agents mark every choice `allow_once`, so the first of several is a guess.
	const once = soleOption(ofKind("allow_once"));
	if (decision === "accept") return once;
	// `allow_always` also covers rules an agent saves to disk; only the id tells them apart.
	return (
		soleOption(
			ofKind("allow_always").filter(({ optionId }) =>
				SESSION_ID.test(optionId),
			),
		) ?? once
	);
}
