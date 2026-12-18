import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	alternativeAnswerForm,
	answered,
	LONG_QUESTION_LONG_ANSWER,
	LONG_QUESTION_SHORT_ANSWER,
	longQuestionForm,
	MIXED_ANSWERS,
	mixedForm,
	pathForm,
	pending,
	SHORT_ANSWERS,
	shortForm,
	singleForm,
} from "./fixtures";
import { QuestionForm } from "./QuestionForm";

const MIN_ANSWER_WIDTH = 96;

const width =
	(className: string): Decorator =>
	(Story) => (
		<div className={className} data-pane>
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
	play: answersFit,
};

export const NarrowPane240: Story = {
	decorators: [width("w-60")],
	args: { form: mixedForm, item: answered(mixedForm, MIXED_ANSWERS) },
	play: answersFit,
};

export const NarrowPaneGerman: Story = {
	...NarrowPane,
	globals: { locale: "de" },
};

export const WidePane: Story = {
	parameters: {
		layoutChecks: {
			wide: "The story pane is wider than the pane of the meta on purpose",
		},
	},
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

export const ReplacesTypedAlternativeWithSelectedChoice: Story = {
	args: {
		form: alternativeAnswerForm,
		item: pending(alternativeAnswerForm),
		onRespond: fn(),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Write my own answer" }),
		);
		await userEvent.type(canvas.getByRole("textbox"), "Pick it up");
		await userEvent.click(canvas.getByRole("button", { name: /^Mail/ }));
		await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();
		await userEvent.click(canvas.getByRole("button", { name: "Submit" }));
		await expect(args.onRespond).toHaveBeenCalledWith("question", {
			type: "form",
			values: { answer: "mail" },
		});
	},
};

const MAX_OPTION_INSET = 70;

const pendingCardFits =
	(page: number): Story["play"] =>
	async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		if (page > 1)
			await userEvent.click(canvas.getByRole("button", { name: "Location" }));
		const card = canvasElement.querySelector("fieldset");
		if (!card) throw new Error("pending card not found");
		const box = card.getBoundingClientRect();
		const footer = card.lastElementChild;
		if (!footer) throw new Error("footer not found");
		const buttons = [...footer.querySelectorAll("button")];
		await expect(buttons.length).toBe(page > 1 ? 3 : 2);
		for (const button of buttons) {
			const rect = button.getBoundingClientRect();
			await expect(rect.left).toBeGreaterThanOrEqual(box.left);
			await expect(rect.right).toBeLessThanOrEqual(box.right);
		}
		const question = card.querySelector("p");
		if (!question) throw new Error("question text not found");
		const textWidth = question.getBoundingClientRect().width;
		for (const option of card.querySelectorAll("button[aria-pressed]")) {
			const column = Math.max(
				...[...option.children].map(
					(child) => child.getBoundingClientRect().width,
				),
			);
			await expect(textWidth - column).toBeLessThanOrEqual(MAX_OPTION_INSET);
		}
		await userEvent.click(
			canvas.getByRole("button", {
				name: /Write my own answer|Eigene Antwort schreiben/,
			}),
		);
		const input = card.querySelector("input");
		if (!input) throw new Error("text answer not found");
		await expect(getComputedStyle(input).textOverflow).toBe("ellipsis");
	};

export const PendingCard160: Story = {
	decorators: [width("w-40")],
	args: { form: pathForm, item: pending(pathForm) },
	play: pendingCardFits(1),
};

export const PendingLastPageCard160: Story = {
	...PendingCard160,
	play: pendingCardFits(2),
};

export const PendingLastPageCard160German: Story = {
	...PendingLastPageCard160,
	globals: { locale: "de" },
};

export const PendingLastPageCard240German: Story = {
	decorators: [width("w-60")],
	args: { form: pathForm, item: pending(pathForm) },
	globals: { locale: "de" },
	play: pendingCardFits(2),
};

export const PendingLastPageWide: Story = {
	args: { form: pathForm, item: pending(pathForm) },
	play: pendingCardFits(2),
};
