import {
	composerAnswer,
	type FormValues,
	isInvalidNumber,
	matchingChoice,
	type QuestionPage,
	questionPages,
} from "@superset/chat/core";
import type {
	ApprovalRequest,
	Decision,
	FormField,
} from "@superset/chat/protocol";
import { z } from "zod";
import { RequestError } from "../requestError";

export const requestAnswerSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("accept") }),
	z.object({ type: z.literal("accept_for_session") }),
	z.object({ type: z.literal("decline") }),
	z.object({ type: z.literal("cancel") }),
	/** `option` is an option's id or its label. */
	z.object({ type: z.literal("option"), option: z.string().min(1) }),
	/** The answer to a request with one question: labels, values or free text. */
	z.object({
		type: z.literal("answer"),
		answer: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
	}),
	/** Answers by field id, each a label, a value or free text. */
	z.object({
		type: z.literal("form"),
		values: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
	}),
]);
export type RequestAnswer = z.infer<typeof requestAnswerSchema>;

type RequestOption = NonNullable<ApprovalRequest["options"]>[number];

function invalid(item: ApprovalRequest, message: string): RequestError {
	return new RequestError("answer_invalid", message, item.id);
}

function listed(options: readonly RequestOption[]): string {
	if (options.length === 0) return "none";
	return options
		.map(({ optionId, label, kind }) =>
			[`"${label}"`, `(${optionId}${kind ? `, ${kind}` : ""})`].join(" "),
		)
		.join(", ");
}

/**
 * The option is picked by its declared kind. An adapter given a bare
 * accept or decline matches words in the labels, and those name commands:
 * "don't ask again for node" holds a "no".
 */
function optionOfKind(
	item: ApprovalRequest,
	options: readonly RequestOption[],
	what: string,
	kind: NonNullable<RequestOption["kind"]>,
	prefer: (option: RequestOption) => boolean,
	only = false,
): Decision {
	const ofKind = options.filter((option) => option.kind === kind);
	const chosen = ofKind.find(prefer) ?? (only ? undefined : ofKind[0]);
	if (!chosen)
		throw invalid(
			item,
			`Request ${item.id} has no option to ${what}. Pick one of its options: ${listed(options)}.`,
		);
	return { type: "option", optionId: chosen.optionId };
}

function lastsForSession({ optionId, label }: RequestOption): boolean {
	return (
		/(^|[_-])session$/i.test(optionId) ||
		/\b(this|the) (session|conversation)$/i.test(label)
	);
}

function named(option: RequestOption, wanted: string): boolean {
	return option.label.toLowerCase() === wanted.toLowerCase();
}

function choicesOf(field: FormField): string {
	if (field.input === "boolean") return "yes or no";
	if (field.options?.length)
		return field.options.map(({ label }) => `"${label}"`).join(", ");
	return field.input === "integer" ? "a whole number" : "a number";
}

function fieldsOf(fields: readonly FormField[]): string {
	return questionPages(fields)
		.map(({ field }) => `${field.id}${field.title ? ` (${field.title})` : ""}`)
		.join(", ");
}

function pageValues(
	item: ApprovalRequest,
	{ field, other }: QuestionPage,
	value: string | string[],
): FormValues {
	if (field.input === "text") return { [field.id]: [value].flat().join("\n") };
	const texts = [value].flat().map((text) => text.trim());
	if (field.input === "number" || field.input === "integer") {
		const [text = ""] = texts;
		if (texts.length > 1 || !text || isInvalidNumber(field, text))
			throw invalid(item, `Field ${field.id} takes ${choicesOf(field)}.`);
		return { [field.id]: text };
	}
	const chosen: string[] = [];
	const typed: string[] = [];
	for (const text of texts) {
		const choice = matchingChoice(field, text);
		if (choice === undefined) typed.push(text);
		else chosen.push(choice);
	}
	if (typed.length > 0 && !other)
		throw invalid(
			item,
			`"${typed.join('", "')}" is not a choice of field ${field.id}. Its choices: ${choicesOf(field)}.`,
		);
	if (field.input !== "multi" && texts.length > 1)
		throw invalid(item, `Field ${field.id} takes one answer.`);
	const [first] = chosen;
	return {
		...(field.input === "multi" && chosen.length ? { [field.id]: chosen } : {}),
		...(field.input !== "multi" && first !== undefined
			? { [field.id]: first }
			: {}),
		...(other && typed.length ? { [other.id]: typed.join(", ") } : {}),
	};
}

function formDecision(
	item: ApprovalRequest,
	fields: readonly FormField[],
	answers: FormValues,
): Decision {
	const pages = questionPages(fields);
	const values: FormValues = {};
	for (const [id, answer] of Object.entries(answers)) {
		const page = pages.find(({ field }) => field.id === id);
		const typed = pages.find(({ other }) => other?.id === id)?.other;
		if (page) Object.assign(values, pageValues(item, page, answer));
		else if (typed)
			Object.assign(values, pageValues(item, { field: typed }, answer));
		else
			throw invalid(
				item,
				`Request ${item.id} has no field ${id}. Its fields: ${fieldsOf(fields)}.`,
			);
	}
	const missing = fields.filter(
		(field) => field.required && !values[field.id]?.length,
	);
	if (missing.length > 0)
		throw invalid(
			item,
			`Request ${item.id} still needs an answer for ${fieldsOf(missing)}.`,
		);
	if (Object.keys(values).length === 0)
		throw invalid(
			item,
			`Give at least one answer. Fields of request ${item.id}: ${fieldsOf(fields)}.`,
		);
	return { type: "form", values };
}

function questionDecision(
	item: ApprovalRequest,
	fields: readonly FormField[],
	answer: RequestAnswer,
): Decision {
	const pages = questionPages(fields);
	const [page] = pages;
	switch (answer.type) {
		case "decline":
		case "cancel":
			return { type: answer.type };
		case "form":
			return formDecision(item, fields, answer.values);
		case "option":
			if (
				page &&
				pages.length === 1 &&
				matchingChoice(page.field, answer.option) === undefined
			)
				throw invalid(
					item,
					`"${answer.option}" is not a choice of request ${item.id}. Its choices: ${choicesOf(page.field)}.`,
				);
			return questionDecision(item, fields, {
				type: "answer",
				answer: answer.option,
			});
		case "answer": {
			const typed = [answer.answer].flat();
			const [text = ""] = typed;
			const decision =
				typed.length === 1
					? composerAnswer(item, [{ type: "text", text }])
					: null;
			if (decision) return decision;
			if (!page || pages.length > 1)
				throw invalid(
					item,
					`Request ${item.id} asks ${pages.length} questions. Answer each by its field id: ${fieldsOf(fields)}.`,
				);
			return formDecision(item, fields, { [page.field.id]: answer.answer });
		}
		default:
			throw invalid(
				item,
				`Request ${item.id} is a question, so it takes an answer, not an approval.`,
			);
	}
}

/** The protocol decision for a caller's answer. Throws when it does not fit the request. */
export function requestDecision(
	item: ApprovalRequest,
	answer: RequestAnswer,
): Decision {
	if (item.form) return questionDecision(item, item.form.fields, answer);
	const options = item.options ?? [];
	switch (answer.type) {
		case "cancel":
			return { type: "cancel" };
		case "accept":
			if (options.length === 0) return { type: "accept" };
			return optionOfKind(
				item,
				options,
				"allow it once",
				"allow_once",
				() => true,
			);
		case "accept_for_session":
			if (options.length === 0 && !item.link)
				return { type: "accept_for_session" };
			return optionOfKind(
				item,
				options,
				"allow it for the session only",
				"allow_always",
				lastsForSession,
				true,
			);
		case "decline":
			if (options.length === 0) return { type: "decline" };
			return optionOfKind(
				item,
				options,
				"decline it once",
				"reject_once",
				({ optionId }) => /^(decline|deny|reject)/i.test(optionId),
			);
		case "option": {
			const byId = options.find(({ optionId }) => optionId === answer.option);
			const byLabel = options.filter((option) => named(option, answer.option));
			const chosen = byId ?? (byLabel.length === 1 ? byLabel[0] : undefined);
			if (!chosen)
				throw invalid(
					item,
					options.length
						? `"${answer.option}" does not name one option of request ${item.id}. Its options: ${listed(options)}.`
						: `Request ${item.id} has no options. Allow, decline or cancel it.`,
				);
			return { type: "option", optionId: chosen.optionId };
		}
		default:
			throw invalid(
				item,
				`Request ${item.id} asks for a permission, so it takes an approval or one of its options, not an answer.${options.length ? ` Its options: ${listed(options)}.` : ""}`,
			);
	}
}

export function isRefusal(item: ApprovalRequest, decision: Decision): boolean {
	if (decision.type === "decline" || decision.type === "cancel") return true;
	if (decision.type !== "option") return false;
	return !!item.options
		?.find(({ optionId }) => optionId === decision.optionId)
		?.kind?.startsWith("reject");
}
