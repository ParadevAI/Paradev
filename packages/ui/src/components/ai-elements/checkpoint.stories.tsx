import type { Meta, StoryObj } from "@storybook/react-vite";
import { GitCommitHorizontalIcon } from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Checkpoint, CheckpointIcon, CheckpointTrigger } from "./checkpoint";

const meta = {
	title: "AI Elements/Checkpoint",
	component: Checkpoint,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Checkpoint>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	render: () => (
		<Checkpoint>
			<CheckpointIcon />
			<CheckpointTrigger onClick={fn()}>Restore checkpoint</CheckpointTrigger>
		</Checkpoint>
	),
};

export const TooltipOpen: Story = {
	render: () => (
		<Checkpoint>
			<CheckpointIcon />
			<CheckpointTrigger
				onClick={fn()}
				tooltip="Reverts the files and the conversation to this point"
			>
				Restore checkpoint
			</CheckpointTrigger>
		</Checkpoint>
	),
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button"));
		await waitFor(() =>
			expect(within(document.body).getByRole("tooltip")).toBeInTheDocument(),
		);
	},
};

export const CustomIcon: Story = {
	render: () => (
		<Checkpoint>
			<CheckpointIcon>
				<GitCommitHorizontalIcon className="size-4 shrink-0" />
			</CheckpointIcon>
			<CheckpointTrigger onClick={fn()} variant="outline">
				Restore to 4b1d0e7
			</CheckpointTrigger>
		</Checkpoint>
	),
};

export const Disabled: Story = {
	render: () => (
		<Checkpoint>
			<CheckpointIcon />
			<CheckpointTrigger disabled>Restoring…</CheckpointTrigger>
		</Checkpoint>
	),
};

export const BetweenMessages: Story = {
	render: () => (
		<div className="flex flex-col gap-4">
			<p className="ml-auto w-fit rounded-lg bg-secondary px-4 py-2">
				Rename the archive button to "Archive workspace".
			</p>
			<p>Done. I updated the label and its three translations.</p>
			<Checkpoint>
				<CheckpointIcon />
				<CheckpointTrigger onClick={fn()}>Restore checkpoint</CheckpointTrigger>
			</Checkpoint>
			<p className="ml-auto w-fit rounded-lg bg-secondary px-4 py-2">
				Now move it into the overflow menu.
			</p>
		</div>
	),
};
