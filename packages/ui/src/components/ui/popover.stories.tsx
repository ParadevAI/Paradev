import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import { Input } from "./input";
import { Label } from "./label";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
	PopoverTrigger,
} from "./popover";

const meta = {
	title: "UI/Popover",
	component: Popover,
	args: { onOpenChange: fn() },
	decorators: [
		(Story) => (
			<div className="flex h-[420px] items-center justify-center bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

function BranchDetails() {
	return (
		<div className="grid gap-1 text-sm">
			<p className="font-medium">fix/terminal-resize</p>
			<p className="text-muted-foreground">
				3 commits ahead of main. Last push 12 minutes ago by Claude Code.
			</p>
		</div>
	);
}

const dialogIsOpen: Story["play"] = async () => {
	await waitFor(() =>
		expect(within(document.body).getByRole("dialog")).toBeVisible(),
	);
};

export const Open: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Branch details</Button>
			</PopoverTrigger>
			<PopoverContent>
				<BranchDetails />
			</PopoverContent>
		</Popover>
	),
	play: dialogIsOpen,
};

export const OpenedByClick: Story = {
	render: Open.render,
	play: async (context) => {
		await userEvent.click(
			within(context.canvasElement).getByRole("button", {
				name: "Branch details",
			}),
		);
		await dialogIsOpen(context);
		await expect(context.args.onOpenChange).toHaveBeenCalledWith(true);
	},
};

export const AlignedToStartOnTop: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Branch details</Button>
			</PopoverTrigger>
			<PopoverContent side="top" align="start" sideOffset={12}>
				<BranchDetails />
			</PopoverContent>
		</Popover>
	),
	play: dialogIsOpen,
};

export const WithForm: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Rename workspace</Button>
			</PopoverTrigger>
			<PopoverContent className="w-80" align="start">
				<form className="grid gap-3">
					<div className="grid gap-1.5">
						<Label htmlFor="workspace-name">Workspace name</Label>
						<Input id="workspace-name" defaultValue="Fix terminal resize" />
					</div>
					<div className="grid gap-1.5">
						<Label htmlFor="workspace-branch">Branch</Label>
						<Input id="workspace-branch" defaultValue="fix/terminal-resize" />
					</div>
					<Button type="button" size="sm" className="justify-self-end">
						Save
					</Button>
				</form>
			</PopoverContent>
		</Popover>
	),
	play: dialogIsOpen,
};

export const AnchoredToAnotherElement: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Popover {...args}>
			<div className="flex items-center gap-6">
				<PopoverAnchor asChild>
					<div className="rounded-md border px-3 py-2 text-sm">
						Pull request #10556
					</div>
				</PopoverAnchor>
				<PopoverTrigger asChild>
					<Button variant="ghost" size="sm">
						Show checks
					</Button>
				</PopoverTrigger>
			</div>
			<PopoverContent align="start">
				<ul className="grid gap-1 text-sm">
					<li>Lint passed</li>
					<li>Typecheck passed</li>
					<li>Stories running</li>
				</ul>
			</PopoverContent>
		</Popover>
	),
	play: dialogIsOpen,
};
