import type { Meta, StoryObj } from "@storybook/react-vite";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "./reasoning";

const THOUGHTS = `The failing test expects \`parseWorktreeList\` to keep detached HEAD entries, but the parser drops any block without a \`branch\` line.

Two options:

1. Treat a missing \`branch\` line as detached and keep the entry.
2. Filter detached entries in the caller instead.

Option 1 matches what \`git worktree list --porcelain\` reports, so I will change the parser and add a regression test.`;

const PARTIAL_THOUGHTS = `The failing test expects \`parseWorktreeList\` to keep detached HEAD entries, but the parser drops any block without a \`branch\` line.

Two options:

1. Treat a missing \`branch\``;

const meta = {
	title: "AI Elements/Reasoning",
	component: Reasoning,
	args: { defaultOpen: false, duration: 12 },
	render: (args) => (
		<Reasoning {...args}>
			<ReasoningTrigger />
			<ReasoningContent>{THOUGHTS}</ReasoningContent>
		</Reasoning>
	),
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Reasoning>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Expanded: Story = { args: { open: true } };

export const Streaming: Story = {
	args: { isStreaming: true, open: true, duration: undefined },
	render: (args) => (
		<Reasoning {...args}>
			<ReasoningTrigger />
			<ReasoningContent>{PARTIAL_THOUGHTS}</ReasoningContent>
		</Reasoning>
	),
};

export const OneSecond: Story = { args: { duration: 1 } };

export const UnknownDuration: Story = { args: { duration: undefined } };

export const CustomMessage: Story = {
	args: { duration: 94 },
	render: (args) => (
		<Reasoning {...args}>
			<ReasoningTrigger
				getThinkingMessage={(isStreaming, duration) =>
					isStreaming ? (
						<p>Planning the change</p>
					) : (
						<p>
							Planned for {Math.floor((duration ?? 0) / 60)}m{" "}
							{(duration ?? 0) % 60}s
						</p>
					)
				}
			/>
			<ReasoningContent>{THOUGHTS}</ReasoningContent>
		</Reasoning>
	),
};
