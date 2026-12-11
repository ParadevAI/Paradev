import type { FormValues } from "@superset/chat/core";
import type { ApprovalRequest, FormField } from "@superset/chat/protocol";

type Form = NonNullable<ApprovalRequest["form"]>;

const ROLLOUT: FormField = {
	id: "rollout",
	input: "single",
	title: "Rollout",
	options: [
		{ value: "staged", label: "Staged" },
		{ value: "all", label: "All at once" },
	],
};

const LONG_QUESTION: FormField = {
	id: "plan",
	input: "single",
	title:
		"How should we run the training plan for the new model before the evaluation window closes on Friday?",
	options: [
		{ value: "stage", label: "Stage the fine-tuning" },
		{
			value: "parallel",
			label:
				"Run the fine-tuning and the evaluation suite in parallel on separate machines, then compare the results before we merge",
		},
	],
};

const TARGETS: FormField = {
	id: "targets",
	input: "multi",
	title: "Which platforms should the release build cover?",
	options: [
		{ value: "mac", label: "macOS arm64" },
		{ value: "macx", label: "macOS x64" },
		{ value: "linux", label: "Linux AppImage" },
		{ value: "win", label: "Windows installer" },
	],
};

const TOKEN: FormField = {
	id: "token",
	input: "text",
	title: "Which callback URL should the webhook use?",
};

const BRANCH: FormField = {
	id: "branch",
	input: "single",
	title: "Which branch should the hotfix go to?",
	options: [
		{ value: "main", label: "main" },
		{ value: "release", label: "release/2.4" },
	],
};
const BRANCH_OTHER: FormField = {
	id: "branch_custom",
	input: "text",
	title: "Other",
};

const RETRY: FormField = {
	id: "retry",
	input: "single",
	title: "Retry",
	description:
		"How many times should the service retry a stranded session before it gives up?",
	options: [
		{
			value: "three",
			label: "Three times",
			description: "Retry with backoff.",
		},
		{ value: "never", label: "Never", description: "Fail at once." },
	],
};
const LOCATION: FormField = {
	id: "location",
	input: "single",
	title: "Location",
	description: "Where should the recovery notes live so both teams find them?",
	options: [
		{
			value: "docs",
			label: "docs/recovery.md",
			description: "A document in the top-level docs folder.",
		},
		{
			value: "readme",
			label: "packages/host-service/README.md",
			description: "In the service package README.",
		},
	],
};
const LOCATION_OTHER: FormField = {
	id: "location_custom",
	input: "text",
	title: "Other",
};

export const alternativeAnswerForm: Form = {
	message: "Which delivery method should we use?",
	fields: [
		{
			id: "answer",
			input: "single",
			options: [
				{ value: "mail", label: "Mail" },
				{ value: "courier", label: "Courier" },
			],
		},
		{ id: "answer_custom", input: "text", alternativeOnly: true },
	],
};

export const pathForm: Form = {
	message: "Recovery notes",
	fields: [
		RETRY,
		{ id: "retry_custom", input: "text", title: "Other" },
		LOCATION,
		LOCATION_OTHER,
	],
};

export const shortForm: Form = {
	message: "Pick a rollout",
	fields: [ROLLOUT, { ...TARGETS, title: "Targets" }],
};

export const longQuestionForm: Form = {
	message: "Plan the training run",
	fields: [LONG_QUESTION, BRANCH],
};

export const mixedForm: Form = {
	message: "Release questions",
	fields: [LONG_QUESTION, TARGETS, TOKEN, BRANCH, BRANCH_OTHER],
};

export const singleForm: Form = {
	message:
		"How should we run the training plan for the new model before the evaluation window closes on Friday?",
	fields: [LONG_QUESTION],
};

export function pending(form: Form): ApprovalRequest {
	return { ...answered(form, {}), status: "pending", decision: undefined };
}

export function answered(form: Form, values: FormValues): ApprovalRequest {
	return {
		id: "question",
		startedAtMs: 0,
		kind: "approval_request",
		targetItemId: null,
		title: "Question",
		status: "answered",
		form,
		decision: { type: "form", values },
	};
}

export const SHORT_ANSWERS: FormValues = {
	rollout: "staged",
	targets: ["mac"],
};

export const LONG_QUESTION_SHORT_ANSWER: FormValues = {
	plan: "stage",
	branch: "main",
};

export const LONG_QUESTION_LONG_ANSWER: FormValues = {
	plan: "parallel",
	branch: "release",
};

export const MIXED_ANSWERS: FormValues = {
	plan: "stage",
	targets: ["mac", "macx", "linux", "win"],
	token:
		"https://hooks.example.com/v1/callback?token=c2stbGl2ZS0wMTIzNDU2Nzg5YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY",
	branch_custom: "hotfix/payment-webhook-retry",
};
