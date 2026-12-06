import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Suggestion, Suggestions } from "./suggestion";

const prompts = [
	"Fix the failing typecheck",
	"Write tests for the retry helper",
	"Review my last commit",
];

const manyPrompts = [
	...prompts,
	"Explain how workspaces are created",
	"Find every caller of parseWorktreeList",
	"Add a Storybook story for the sidebar",
	"Draft a PR description for this branch",
	"Rebase this branch onto main and resolve the conflicts",
];

const meta = {
	title: "AI Elements/Suggestion",
	component: Suggestion,
	args: { suggestion: "Fix the failing typecheck", onClick: fn() },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Suggestion>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await expect(args.onClick).toHaveBeenCalledWith(
			"Fix the failing typecheck",
		);
	},
};

export const Row: Story = {
	render: (args) => (
		<Suggestions>
			{prompts.map((prompt) => (
				<Suggestion {...args} key={prompt} suggestion={prompt} />
			))}
		</Suggestions>
	),
};

export const OverflowingRow: Story = {
	render: (args) => (
		<Suggestions>
			{manyPrompts.map((prompt) => (
				<Suggestion {...args} key={prompt} suggestion={prompt} />
			))}
		</Suggestions>
	),
};

export const CustomLabel: Story = {
	args: {
		suggestion:
			"Run bun run lint:fix, then bun run typecheck, and fix every error",
		children: "Run CI checks",
	},
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Run CI checks" }),
		);
		await expect(args.onClick).toHaveBeenCalledWith(args.suggestion);
	},
};

export const Disabled: Story = { args: { disabled: true } };

export const SecondaryVariant: Story = {
	args: { variant: "secondary", size: "default" },
};
