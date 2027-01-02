import type { ApprovalRequest, FormField } from "@superset/chat/protocol";
import { STARTED_AT_MS } from "../../../../fixtures";

type Form = NonNullable<ApprovalRequest["form"]>;
type Values = Extract<
	NonNullable<ApprovalRequest["decision"]>,
	{ type: "form" }
>["values"];

const DATABASE: FormField = {
	id: "database",
	input: "single",
	title: "Database",
	options: [
		{ value: "neon", label: "Neon branch" },
		{ value: "local", label: "Local Postgres" },
	],
};
const DATABASE_OTHER: FormField = {
	id: "database_custom",
	input: "text",
	title: "Other",
};
const CHECKS: FormField = {
	id: "checks",
	input: "multi",
	title: "Checks",
	description: "Which checks should run first?",
	options: [
		{ value: "types", label: "Typecheck" },
		{ value: "lint", label: "Lint" },
		{ value: "tests", label: "Tests" },
	],
};

export const ONE_QUESTION: Form = {
	message: "Which database should the preview use?",
	fields: [DATABASE, DATABASE_OTHER],
};

export const LONG_QUESTION: Form = {
	message:
		"Which database should the preview use, given that the replica at postgres://replica.internal.example.com:5432/preview_branch_for_pull_requests is read-only and resets each day?",
	fields: [DATABASE, DATABASE_OTHER],
};

export const TWO_QUESTIONS: Form = {
	message: "Please answer the following questions.",
	fields: [DATABASE, DATABASE_OTHER, CHECKS],
};

export function answered(form: Form, values: Values): ApprovalRequest {
	return {
		id: "approval-question",
		kind: "approval_request",
		startedAtMs: STARTED_AT_MS + 2_000,
		targetItemId: "tool-question",
		title: form.message,
		status: "answered",
		form,
		decision: { type: "form", values },
	};
}
