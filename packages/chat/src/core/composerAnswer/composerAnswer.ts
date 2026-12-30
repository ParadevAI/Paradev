import type {
	ApprovalRequest,
	Decision,
	FormField,
	UserContent,
} from "../../protocol";
import { isInvalidNumber, questionPages } from "../questionPages/questionPages";
import { isBlockingApproval } from "../timeline/deriveTimeline";
import { userMessageText } from "../transcript/transcript";

const YES = /^(yes|y|true)$/i;
const NO = /^(no|n|false)$/i;

export function matchingChoice(
	field: FormField,
	text: string,
): string | undefined {
	if (field.input === "boolean") {
		if (YES.test(text)) return "true";
		if (NO.test(text)) return "false";
		return undefined;
	}
	const options = field.options ?? [];
	const wanted = text.toLowerCase();
	return (
		options.find(({ label }) => label === text) ??
		options.find(({ value }) => value === text) ??
		options.find(
			({ label, value }) =>
				label.toLowerCase() === wanted || value.toLowerCase() === wanted,
		)
	)?.value;
}

export function composerAnswer(
	approval: ApprovalRequest,
	content: UserContent[],
): Decision | null {
	if (!approval.form) return null;
	const text = userMessageText({ content }).trim();
	if (text === "" || content.some((part) => part.type !== "text")) return null;
	const { fields, nonBlocking } = approval.form;
	const [page, ...rest] = questionPages(fields);
	const [note] = rest;
	const optionalNote =
		nonBlocking &&
		rest.length === 1 &&
		note &&
		!note.field.required &&
		note.field.noteFor === page?.field.id &&
		!note.other;
	if (!page || (rest.length > 0 && !optionalNote)) return null;
	const { field, other } = page;
	const answer = (id: string, value: string | string[]): Decision => ({
		type: "form",
		values: { [id]: value },
	});

	const choice = matchingChoice(field, text);
	if (choice !== undefined) {
		return answer(field.id, field.input === "multi" ? [choice] : choice);
	}
	if (other) return answer(other.id, text);
	if (field.input === "text") return answer(field.id, text);
	if (
		(field.input === "number" || field.input === "integer") &&
		!isInvalidNumber(field, text)
	) {
		return answer(field.id, text);
	}
	return null;
}

export function composerApprovals(
	approvals: readonly ApprovalRequest[],
	content: UserContent[],
) {
	const main = approvals.filter((approval) => !approval.parentItemId);
	const blocking = main.filter(isBlockingApproval);
	const candidates = blocking.length ? blocking : main;
	const [question] = candidates;
	const decision =
		candidates.length === 1 && question
			? composerAnswer(question, content)
			: null;
	return {
		answer: question && decision ? { id: question.id, decision } : null,
		blocking,
	};
}
