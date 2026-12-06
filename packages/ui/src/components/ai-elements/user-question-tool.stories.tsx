import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { UserQuestionTool } from "./user-question-tool";

const packageManager = {
	question: "Which package manager should the new template use?",
	header: "Package manager",
	options: [
		{ label: "bun", description: "Matches the rest of the monorepo" },
		{ label: "pnpm", description: "Strict node_modules, wide CI support" },
		{ label: "npm", description: "No extra install step for contributors" },
	],
};

const checks = {
	question: "Which checks should run before each commit?",
	header: "Pre-commit",
	multiSelect: true,
	options: [
		{ label: "Lint", description: "biome check on staged files" },
		{ label: "Typecheck", description: "tsc --noEmit for changed packages" },
		{ label: "Unit tests", description: "bun test for changed packages" },
		{ label: "Story tests", description: "vitest run --project=storybook" },
	],
};

const branch = {
	question: "Where should I open the pull request?",
	options: [{ label: "main" }, { label: "release/1.42" }],
};

const meta = {
	title: "AI Elements/UserQuestionTool",
	component: UserQuestionTool,
	args: { questions: [packageManager], onAnswer: fn(), onSkip: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof UserQuestionTool>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleSelect: Story = {};

export const NoHeaderOrDescriptions: Story = {
	args: { questions: [branch] },
};

export const MultiSelectWithChoices: Story = {
	args: { questions: [checks] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /Lint/ }));
		await userEvent.click(canvas.getByRole("button", { name: /Typecheck/ }));
		await expect(canvas.getByRole("button", { name: /Submit/ })).toBeEnabled();
	},
};

export const SeveralQuestions: Story = {
	args: { questions: [packageManager, checks, branch] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("1 / 3")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: /Continue/ }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("button", { name: "Previous question" }),
		).toBeDisabled();
		await userEvent.click(
			canvas.getByRole("button", { name: "Next question" }),
		);
		await expect(canvas.getByText("2 / 3")).toBeVisible();
	},
};

export const AdvancesAfterAnswer: Story = {
	args: { questions: [packageManager, checks, branch] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: /bun/ }));
		await expect(await canvas.findByText("2 / 3")).toBeVisible();
		await expect(await canvas.findByText(checks.question)).toBeVisible();
	},
};

export const KeyboardAnswer: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.keyboard("2");
		await userEvent.keyboard("{Enter}");
		await expect(args.onAnswer).toHaveBeenCalledWith({
			[packageManager.question]: "pnpm",
		});
		await expect(await canvas.findByText("Sending...")).toBeVisible();
	},
};

export const Skipped: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Skip All" }));
		await expect(args.onSkip).toHaveBeenCalledTimes(1);
		await expect(args.onAnswer).not.toHaveBeenCalled();
		await expect(canvas.getByRole("button", { name: /bun/ })).toBeDisabled();
	},
};
