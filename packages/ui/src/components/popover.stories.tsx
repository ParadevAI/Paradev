import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
	PopoverTrigger,
} from "./popover";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

const meta = {
	title: "Popover (components)",
	component: Popover,
	args: { defaultOpen: true },
	decorators: [
		(Story) => (
			<div className="flex min-h-80 items-start justify-center bg-background p-12 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Popover>;

export default meta;
type Story = StoryObj<typeof meta>;

const openPopover = () =>
	waitFor(() =>
		expect(
			document.body.querySelector('[data-slot="popover-content"]'),
		).toBeVisible(),
	);

export const Default: Story = {
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Branch details</Button>
			</PopoverTrigger>
			<PopoverContent>
				<div className="space-y-1 text-sm">
					<p className="font-medium">terminal-scroll-fix</p>
					<p className="text-muted-foreground">
						3 commits ahead of main. Last push 2 hours ago.
					</p>
				</div>
			</PopoverContent>
		</Popover>
	),
	play: openPopover,
};

export const WithForm: Story = {
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Rename workspace</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-80 space-y-3">
				<div className="space-y-2">
					<Label htmlFor="workspace-name">Workspace name</Label>
					<Input id="workspace-name" defaultValue="terminal-scroll-fix" />
				</div>
				<div className="flex justify-end gap-2">
					<Button variant="ghost" size="sm">
						Cancel
					</Button>
					<Button size="sm">Rename</Button>
				</div>
			</PopoverContent>
		</Popover>
	),
	play: openPopover,
};

export const AlignEnd: Story = {
	render: (args) => (
		<Popover {...args}>
			<PopoverTrigger asChild>
				<Button variant="outline">Checks</Button>
			</PopoverTrigger>
			<PopoverContent align="end" side="bottom" sideOffset={12}>
				<p className="text-sm">12 of 14 checks passed. 2 are still running.</p>
			</PopoverContent>
		</Popover>
	),
	play: openPopover,
};

export const Anchored: Story = {
	render: (args) => (
		<Popover {...args}>
			<PopoverAnchor asChild>
				<div className="flex w-96 items-center justify-between rounded-md border px-3 py-2 text-sm">
					<span>fix(terminal): keep scroll position on resize</span>
					<PopoverTrigger asChild>
						<Button variant="ghost" size="sm">
							Reviewers
						</Button>
					</PopoverTrigger>
				</div>
			</PopoverAnchor>
			<PopoverContent className="w-96">
				<p className="text-sm text-muted-foreground">
					Maya Okafor approved. Daniel Reyes requested changes.
				</p>
			</PopoverContent>
		</Popover>
	),
	play: openPopover,
};

export const OpensOnClick: Story = {
	args: { defaultOpen: false },
	render: Default.render,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Branch details" }),
		);
		await openPopover();
	},
};
