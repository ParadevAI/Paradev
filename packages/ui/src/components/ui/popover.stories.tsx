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
	await waitFor(() => {
		const dialog = within(document.body).getByRole("dialog");
		expect(dialog).toBeVisible();
		expect(dialog).toHaveAccessibleName();
	});
};

export const Open: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Branch details</Button>
			</PopoverTrigger>
			<PopoverContent aria-label="Branch details">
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
			<PopoverContent
				side="top"
				align="start"
				sideOffset={12}
				aria-label="Branch details"
			>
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
			<PopoverContent
				className="w-80"
				align="start"
				aria-label="Rename workspace"
			>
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
			{/* The anchor must mount after the trigger. Radix remounts the trigger when an anchor registers, and a trigger that mounted last stays the anchor as a detached node. */}
			<div className="flex items-center gap-6">
				<PopoverTrigger asChild>
					<Button variant="ghost" size="sm">
						Show checks
					</Button>
				</PopoverTrigger>
				<PopoverAnchor asChild>
					<div className="rounded-md border px-3 py-2 text-sm">
						Pull request #10556
					</div>
				</PopoverAnchor>
			</div>
			<PopoverContent align="start" aria-label="Checks">
				<ul className="grid gap-1 text-sm">
					<li>Lint passed</li>
					<li>Typecheck passed</li>
					<li>Stories running</li>
				</ul>
			</PopoverContent>
		</Popover>
	),
	play: async ({ canvasElement }) => {
		const anchor = within(canvasElement).getByText("Pull request #10556");
		await waitFor(() => {
			const content = within(document.body).getByRole("dialog");
			expect(content).toBeVisible();
			const anchorRect = anchor.getBoundingClientRect();
			const contentRect = content.getBoundingClientRect();
			expect(Math.abs(contentRect.left - anchorRect.left)).toBeLessThan(2);
			expect(Math.abs(contentRect.top - anchorRect.bottom)).toBeLessThan(16);
		});
	},
};
