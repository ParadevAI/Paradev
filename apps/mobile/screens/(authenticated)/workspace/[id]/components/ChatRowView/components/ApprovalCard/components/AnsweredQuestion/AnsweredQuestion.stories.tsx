import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { AnsweredQuestion } from "./AnsweredQuestion";
import {
	answered,
	LONG_QUESTION,
	ONE_QUESTION,
	TWO_QUESTIONS,
} from "./fixtures";

const meta = {
	title: "workspace/AnsweredQuestion",
	component: AnsweredQuestion,
	parameters: { fullBleed: true },
	decorators: [
		(Story) => (
			<View className="w-full px-4">
				<Story />
			</View>
		),
	],
	args: {
		approval: answered(ONE_QUESTION, { database: "neon" }),
		form: ONE_QUESTION,
	},
} satisfies Meta<typeof AnsweredQuestion>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OneQuestion: Story = {};

/** A multi-select answer, and a typed answer next to a choice. */
export const SeveralQuestions: Story = {
	args: {
		approval: answered(TWO_QUESTIONS, {
			database: "neon",
			database_custom: "only the EU region",
			checks: ["types", "lint", "tests"],
		}),
		form: TWO_QUESTIONS,
	},
};

export const LongAnswer: Story = {
	args: {
		approval: answered(ONE_QUESTION, {
			database_custom:
				"Use the staging replica at postgres://replica.internal.example.com:5432/preview_branch_for_pull_requests and drop it when the pull request closes.",
		}),
	},
};

export const LongQuestion: Story = {
	args: {
		approval: answered(LONG_QUESTION, { database: "neon" }),
		form: LONG_QUESTION,
	},
};

export const LongQuestionSkipped: Story = {
	args: {
		approval: { ...answered(LONG_QUESTION, {}), decision: { type: "decline" } },
		form: LONG_QUESTION,
	},
};

export const Skipped: Story = {
	args: {
		approval: { ...answered(ONE_QUESTION, {}), decision: { type: "decline" } },
	},
};

/** Submitted with nothing filled in. */
export const NothingAnswered: Story = {
	args: { approval: answered(ONE_QUESTION, {}) },
};

export const Expired: Story = {
	args: {
		approval: {
			...answered(ONE_QUESTION, {}),
			status: "stale",
			decision: undefined,
		},
	},
};
