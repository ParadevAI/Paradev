import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import {
	answered,
	LONG_QUESTION_LONG_ANSWER,
	LONG_QUESTION_SHORT_ANSWER,
	longQuestionForm,
	MIXED_ANSWERS,
	mixedForm,
	SHORT_ANSWERS,
	shortForm,
	singleForm,
} from "./fixtures";
import { QuestionForm } from "./QuestionForm";

const MIN_ANSWER_WIDTH = 96;
const MIN_NARROW_TEXT_WIDTH = 200;

const width =
	(className: string): Decorator =>
	(Story) => (
		<div className={className}>
			<Story />
		</div>
	);

const meta = {
	component: QuestionForm,
	decorators: [width("w-[36rem]")],
	args: {
		form: longQuestionForm,
		item: answered(longQuestionForm, LONG_QUESTION_SHORT_ANSWER),
		onRespond: fn(),
	},
} satisfies Meta<typeof QuestionForm>;

export default meta;
type Story = StoryObj<typeof meta>;

const answersFit: Story["play"] = async ({ canvasElement }) => {
	const answers = [...canvasElement.querySelectorAll("dd")];
	await expect(answers.length).toBeGreaterThan(0);
	const card = answers[0]?.closest("dl")?.parentElement;
	if (!card) throw new Error("answered card not found");
	const box = card.getBoundingClientRect();
	for (const answer of answers) {
		const rect = answer.getBoundingClientRect();
		await expect(rect.width).toBeGreaterThanOrEqual(MIN_ANSWER_WIDTH);
		await expect(rect.left).toBeGreaterThanOrEqual(box.left);
		await expect(rect.right).toBeLessThanOrEqual(box.right);
		await expect(rect.bottom).toBeLessThanOrEqual(box.bottom);
	}
};

export const ShortQuestionShortAnswer: Story = {
	args: { form: shortForm, item: answered(shortForm, SHORT_ANSWERS) },
	play: answersFit,
};

export const LongQuestionShortAnswer: Story = {
	tags: ["screenshot"],
	play: answersFit,
};

export const LongQuestionLongAnswer: Story = {
	args: { item: answered(longQuestionForm, LONG_QUESTION_LONG_ANSWER) },
	play: answersFit,
};

export const SeveralAnswersUnbrokenWordAndOther: Story = {
	args: { form: mixedForm, item: answered(mixedForm, MIXED_ANSWERS) },
	play: answersFit,
};

export const SingleQuestion: Story = {
	args: {
		form: singleForm,
		item: answered(singleForm, { plan: "stage" }),
	},
	play: answersFit,
};

export const NarrowPane: Story = {
	tags: ["screenshot"],
	decorators: [width("w-80")],
	args: { form: mixedForm, item: answered(mixedForm, MIXED_ANSWERS) },
	play: async (context) => {
		await answersFit(context);
		for (const text of context.canvasElement.querySelectorAll("dt, dd")) {
			await expect(text.getBoundingClientRect().width).toBeGreaterThanOrEqual(
				MIN_NARROW_TEXT_WIDTH,
			);
		}
		const questions = [...context.canvasElement.querySelectorAll("dt")];
		const answers = [...context.canvasElement.querySelectorAll("dd")];
		const [first, second] = questions.map((q) => q.getBoundingClientRect());
		const firstAnswer = answers[0]?.getBoundingClientRect();
		if (!first || !second || !firstAnswer) throw new Error("answered pairs");
		await expect(second.top - firstAnswer.bottom).toBeGreaterThanOrEqual(
			(firstAnswer.top - first.bottom) * 4,
		);
	},
};

export const WidePane: Story = {
	decorators: [width("w-[56rem]")],
	args: { form: mixedForm, item: answered(mixedForm, MIXED_ANSWERS) },
	play: answersFit,
};

export const Skipped: Story = {
	args: {
		item: {
			...answered(longQuestionForm, {}),
			decision: { type: "decline" },
		},
	},
};

export const Expired: Story = {
	args: {
		item: {
			...answered(longQuestionForm, {}),
			status: "stale",
			decision: undefined,
		},
	},
};

export const Pending: Story = {
	tags: ["screenshot"],
	args: {
		form: mixedForm,
		item: {
			...answered(mixedForm, {}),
			status: "pending",
			decision: undefined,
		},
	},
};
