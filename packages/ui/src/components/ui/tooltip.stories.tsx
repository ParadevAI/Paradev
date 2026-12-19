import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArchiveIcon } from "lucide-react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";

const meta = {
	title: "UI/Tooltip",
	component: Tooltip,
	args: { defaultOpen: true },
	decorators: [
		(Story) => (
			<div className="flex justify-center bg-background p-24 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Tooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

const visibleTooltip = () =>
	waitFor(() =>
		expect(
			document.body.querySelector('[data-slot="tooltip-content"]'),
		).toBeVisible(),
	);

export const Default: Story = {
	render: (args) => (
		<Tooltip {...args}>
			<TooltipTrigger asChild>
				<Button variant="outline" size="icon" aria-label="Archive workspace">
					<ArchiveIcon />
				</Button>
			</TooltipTrigger>
			<TooltipContent>Archive workspace</TooltipContent>
		</Tooltip>
	),
	play: visibleTooltip,
};

export const WithArrow: Story = {
	render: (args) => (
		<Tooltip {...args}>
			<TooltipTrigger asChild>
				<Button variant="outline">Create pull request</Button>
			</TooltipTrigger>
			<TooltipContent showArrow>Push the branch first</TooltipContent>
		</Tooltip>
	),
	play: visibleTooltip,
};

const SIDES = ["top", "right", "bottom", "left"] as const;

export const Sides: Story = {
	render: (args) => (
		<div className="grid grid-cols-2 gap-x-40 gap-y-16">
			{SIDES.map((side) => (
				<Tooltip key={side} {...args}>
					<TooltipTrigger asChild>
						<Button variant="outline">Run agent</Button>
					</TooltipTrigger>
					<TooltipContent side={side} showArrow>
						Opens on the {side}
					</TooltipContent>
				</Tooltip>
			))}
		</div>
	),
	play: async () => {
		await waitFor(() =>
			expect(
				document.body.querySelectorAll('[data-slot="tooltip-content"]'),
			).toHaveLength(SIDES.length),
		);
	},
};

export const LongContent: Story = {
	render: (args) => (
		<Tooltip {...args}>
			<TooltipTrigger asChild>
				<Button
					variant="outline"
					disabled
					className="disabled:pointer-events-auto"
				>
					Merge pull request
				</Button>
			</TooltipTrigger>
			<TooltipContent side="bottom">
				This pull request cannot be merged yet. Two required checks are still
				running and one reviewer has requested changes.
			</TooltipContent>
		</Tooltip>
	),
	play: visibleTooltip,
};

export const OpensOnHover: Story = {
	args: { defaultOpen: false },
	render: Default.render,
	play: async ({ canvasElement }) => {
		await userEvent.hover(
			within(canvasElement).getByRole("button", { name: "Archive workspace" }),
		);
		await visibleTooltip();
	},
};

export const OpensOnFocus: Story = {
	args: { defaultOpen: false },
	render: Default.render,
	play: async () => {
		await userEvent.tab();
		await visibleTooltip();
	},
};
