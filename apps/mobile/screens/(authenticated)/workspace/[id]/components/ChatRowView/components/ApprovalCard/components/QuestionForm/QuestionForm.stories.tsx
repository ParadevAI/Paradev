import type { Meta, StoryObj } from "@storybook/react-native";
import type { ApprovalRequest, FormField } from "@superset/chat/protocol";
import { useQuestionDraft } from "@superset/chat/react";
import { type ComponentProps, useEffect } from "react";
import { View } from "react-native";
import { action } from "storybook/actions";
import { QuestionForm } from "./QuestionForm";

const DATABASE_FIELD: FormField = {
	id: "database",
	title: "Database",
	description: "Which database should the preview branch use?",
	input: "single",
	required: true,
	options: [
		{
			value: "neon-branch",
			label: "A new Neon branch",
			description: "Copies production data at the current point in time.",
		},
		{
			value: "local",
			label: "Local Postgres",
			description: "Empty schema, migrations only.",
		},
	],
};

const CHECKS_FIELD: FormField = {
	id: "checks",
	title: "Checks",
	description: "Which checks should run before the pull request opens?",
	input: "multi",
	options: [
		{ value: "typecheck", label: "Typecheck" },
		{ value: "lint", label: "Lint" },
		{ value: "test", label: "Unit tests" },
		{ value: "stories", label: "Story tests" },
	],
};

const TITLE_FIELD: FormField = {
	id: "title",
	title: "Pull request title",
	description: "What should the pull request be called?",
	input: "text",
};

function questionApproval(
	fields: FormField[],
	message = "A few questions before I start",
): ApprovalRequest {
	return {
		id: "approval-question",
		kind: "approval_request",
		startedAtMs: 1_780_412_400_000,
		targetItemId: null,
		title: "Questions",
		status: "pending",
		form: { message, fields },
	};
}

const SINGLE = questionApproval([DATABASE_FIELD]);
const SEVERAL = questionApproval([DATABASE_FIELD, CHECKS_FIELD, TITLE_FIELD]);

const SEVERAL_LAST_REQUIRED = questionApproval([
	DATABASE_FIELD,
	CHECKS_FIELD,
	{ ...TITLE_FIELD, required: true },
]);

function AnsweredForm({
	values,
	...props
}: ComponentProps<typeof QuestionForm> & {
	sessionId: string;
	values: Record<string, string | string[]>;
}) {
	const { setValues, setPageIndex } = useQuestionDraft(
		props.sessionId,
		props.approval.id,
	);
	useEffect(() => {
		setValues(() => values);
		setPageIndex(2);
	}, [setValues, setPageIndex, values]);
	return <QuestionForm {...props} />;
}

const FIRST_TWO_ANSWERS = { database: "local", checks: ["typecheck", "test"] };

const ALL_ANSWERS = {
	...FIRST_TWO_ANSWERS,
	title: "fix(api): hide archived workspaces",
};

const meta = {
	title: "workspace/QuestionForm",
	component: QuestionForm,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		approval: SINGLE,
		form: SINGLE.form as NonNullable<ApprovalRequest["form"]>,
		onRespond: async (approvalId, decision) =>
			action("respond")(approvalId, decision),
	},
} satisfies Meta<typeof QuestionForm>;

export default meta;

type Story = StoryObj<typeof meta>;

/** One required question: Submit waits for an answer. */
export const SingleQuestion: Story = {};

/** Pages with a progress bar and "1 of 3". */
export const SeveralQuestions: Story = {
	args: {
		approval: SEVERAL,
		form: SEVERAL.form as NonNullable<ApprovalRequest["form"]>,
	},
};

export const FromSubagent: Story = { args: { asker: "Plan the release" } };

export const YesOrNo: Story = {
	args: (() => {
		const approval = questionApproval([
			{
				id: "force",
				title: "Force push",
				description: "The branch has diverged. Force push over it?",
				input: "boolean",
			},
		]);
		return {
			approval,
			form: approval.form as NonNullable<ApprovalRequest["form"]>,
		};
	})(),
};

/** A read-only view shows the question without buttons. */
export const ReadOnly: Story = { args: { onRespond: undefined } };

/** A form with no fields shows only its message. */
export const MessageOnly: Story = {
	args: (() => {
		const approval = questionApproval(
			[],
			"Confirm that the staging deploy can be replaced.",
		);
		return {
			approval,
			form: approval.form as NonNullable<ApprovalRequest["form"]>,
		};
	})(),
};

/** The last page of three, answered: Back, and Submit is on. */
export const LastQuestionAnswered: Story = {
	args: {
		approval: SEVERAL_LAST_REQUIRED,
		form: SEVERAL_LAST_REQUIRED.form as NonNullable<ApprovalRequest["form"]>,
	},
	render: (args) => (
		<AnsweredForm
			{...args}
			sessionId="story-last-question-answered"
			values={ALL_ANSWERS}
		/>
	),
};

/** The last page is required and empty: Submit is off. */
export const LastQuestionRequired: Story = {
	args: LastQuestionAnswered.args,
	render: (args) => (
		<AnsweredForm
			{...args}
			sessionId="story-last-question-required"
			values={FIRST_TWO_ANSWERS}
		/>
	),
};
