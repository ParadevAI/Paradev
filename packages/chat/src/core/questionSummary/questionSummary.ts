import type { ApprovalRequest } from "../../protocol";
import { type ApprovalOutcome, approvalOutcome } from "../approvals";
import {
	answerText,
	type BooleanLabels,
	choicesFor,
	type FormValues,
	isPageAnswered,
	questionPages,
} from "../questionPages/questionPages";

export type QuestionSummary = {
	asked: number;
	answers: { id: string; question: string; answer: string }[];
	/** Absent when the answers already say how the form ended. */
	outcome?: ApprovalOutcome;
};

export function questionSummary(
	approval: Pick<ApprovalRequest, "decision" | "status">,
	form: NonNullable<ApprovalRequest["form"]>,
	labels: BooleanLabels,
): QuestionSummary {
	const pages = questionPages(form.fields);
	const values: FormValues =
		approval.decision?.type === "form" ? approval.decision.values : {};
	const answers = pages
		.filter((page) => isPageAnswered(page, values))
		.map(({ field, other }) => {
			const choices = choicesFor(field, labels);
			const label = (value: string) =>
				choices.find((choice) => choice.value === value)?.label ?? value;
			const picked = values[field.id];
			return {
				id: field.id,
				question: field.title ?? field.description ?? form.message,
				answer: [
					answerText(
						Array.isArray(picked) ? picked.map(label) : picked && label(picked),
					),
					other ? answerText(values[other.id]) : "",
				]
					.filter(Boolean)
					.join(", "),
			};
		});
	const outcome = approvalOutcome({ ...approval, form });
	return {
		asked: pages.length,
		answers,
		...(outcome.kind === "answered" && answers.length > 0 ? {} : { outcome }),
	};
}
