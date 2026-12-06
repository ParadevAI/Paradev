import type { Meta, StoryObj } from "@storybook/react-vite";
import { GitBranchIcon } from "lucide-react";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Label } from "./label";

const meta = {
	title: "UI/Label",
	component: Label,
	decorators: [
		(Story) => (
			<div className="w-80 bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { children: "Project name" } };

export const WithIcon: Story = {
	args: {
		children: (
			<>
				<GitBranchIcon className="size-4" />
				Base branch
			</>
		),
	},
};

export const WithInput: Story = {
	render: () => (
		<div className="grid gap-2">
			<Label htmlFor="label-branch">Base branch</Label>
			<Input id="label-branch" defaultValue="main" />
		</div>
	),
};

export const WithCheckbox: Story = {
	render: () => (
		<div className="flex items-center gap-2">
			<Checkbox id="label-auto-pr" defaultChecked />
			<Label htmlFor="label-auto-pr" className="leading-snug">
				Open a pull request when the agent finishes
			</Label>
		</div>
	),
};

export const DisabledPeer: Story = {
	render: () => (
		<div className="flex flex-col-reverse gap-2">
			<Input
				id="label-remote"
				className="peer"
				defaultValue="origin"
				disabled
			/>
			<Label htmlFor="label-remote">Remote</Label>
		</div>
	),
};

export const DisabledGroup: Story = {
	render: () => (
		<div className="group grid gap-2" data-disabled="true">
			<Label htmlFor="label-setup">Setup script</Label>
			<Input id="label-setup" defaultValue="bun install" disabled />
		</div>
	),
};
