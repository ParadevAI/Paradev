import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileCodeIcon } from "lucide-react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Task, TaskContent, TaskItem, TaskItemFile, TaskTrigger } from "./task";

function Steps() {
	return (
		<TaskContent>
			<TaskItem>
				Searched for "parseWorktreeList" across the repository
			</TaskItem>
			<TaskItem>
				Read{" "}
				<TaskItemFile>
					<FileCodeIcon className="size-3" />
					parse-worktree-list.ts
				</TaskItemFile>
			</TaskItem>
			<TaskItem>
				Compared{" "}
				<TaskItemFile>
					<FileCodeIcon className="size-3" />
					host-service/src/git/worktrees.ts
				</TaskItemFile>{" "}
				with{" "}
				<TaskItemFile>
					<FileCodeIcon className="size-3" />
					cli/src/lib/worktrees.ts
				</TaskItemFile>
			</TaskItem>
			<TaskItem>Found 3 callers that still use the duplicate parser</TaskItem>
		</TaskContent>
	);
}

const meta = {
	title: "AI Elements/Task",
	component: Task,
	render: (args) => (
		<Task {...args}>
			<TaskTrigger title="Found the duplicate worktree parsers" />
			<Steps />
		</Task>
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
} satisfies Meta<typeof Task>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const KeyboardToggle: Story = {
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "Found the duplicate worktree parsers",
		});
		await userEvent.tab();
		await expect(trigger).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await waitFor(() =>
			expect(trigger).toHaveAttribute("aria-expanded", "true"),
		);
		await expect(
			within(canvasElement).getByText(
				"Found 3 callers that still use the duplicate parser",
			),
		).toBeVisible();
	},
};

export const Expanded: Story = { args: { defaultOpen: true } };

export const TextOnlySteps: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Task {...args}>
			<TaskTrigger title="Ran the checks" />
			<TaskContent>
				<TaskItem>bun run lint:fix changed 2 files</TaskItem>
				<TaskItem>bun run typecheck passed in 41 packages</TaskItem>
				<TaskItem>bun test passed: 1,284 tests in 96 files</TaskItem>
			</TaskContent>
		</Task>
	),
};

export const CustomTrigger: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Task {...args}>
			<TaskTrigger title="Reviewed pull request 10556">
				<button
					className="flex items-center gap-2 font-medium text-foreground text-sm"
					type="button"
				>
					<FileCodeIcon className="size-4" />
					Reviewed pull request #10556
				</button>
			</TaskTrigger>
			<Steps />
		</Task>
	),
};

export const LongTitle: Story = {
	render: (args) => (
		<div className="w-72">
			<Task {...args}>
				<TaskTrigger title="Traced why the cloud workspace restart leaves the archived flag set after the host reconnects" />
				<Steps />
			</Task>
		</div>
	),
	play: async ({ canvasElement }) => {
		for (const icon of canvasElement.querySelectorAll("svg")) {
			await expect(icon.getBoundingClientRect().width).toBe(16);
		}
	},
};
