import type { Meta, StoryObj } from "@storybook/react-vite";
import { Shimmer } from "./shimmer";

const meta = {
	title: "AI Elements/Shimmer",
	component: Shimmer,
	args: { children: "Working…" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Shimmer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Text: Story = {
	args: {
		variant: "text",
		children: "Refactor the transcript rows and update the tests",
	},
};

export const TruncatedCommand: Story = {
	args: {
		className: "truncate font-mono text-[13px]",
		children:
			"bun install --frozen-lockfile && bun run --cwd packages/db generate && bun run --cwd apps/desktop typecheck && bun test --cwd apps/desktop src/renderer/routes && bun run lint:fix && git status --short && git diff --stat origin/main...HEAD",
	},
	decorators: [
		(Story) => (
			<div className="w-96">
				<Story />
			</div>
		),
	],
};
