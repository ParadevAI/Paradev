import type { Meta, StoryObj } from "@storybook/react-vite";
import { BellIcon, GitPullRequestIcon, InboxIcon } from "lucide-react";
import { expect } from "storybook/test";
import { CountBadge } from "./count-badge";

const meta = {
	title: "UI/CountBadge",
	component: CountBadge,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: { children: "3", className: "ring-background" },
	render: (args) => (
		<span className="relative inline-flex">
			<BellIcon className="size-4" />
			<CountBadge {...args} />
		</span>
	),
} satisfies Meta<typeof CountBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Small: Story = { args: { size: "sm" } };

export const TwoDigits: Story = { args: { children: "24" } };

const ICON_OVERLAP = 8;

export const Overflow: Story = {
	args: { children: "99+" },
	play: async ({ canvasElement }) => {
		const icon = canvasElement.querySelector("svg");
		const badge = canvasElement.querySelector("[data-slot=count-badge]");
		await expect(icon).not.toBeNull();
		await expect(badge).not.toBeNull();
		await expect(badge?.getBoundingClientRect().left).toBeGreaterThanOrEqual(
			(icon?.getBoundingClientRect().right ?? Number.POSITIVE_INFINITY) -
				ICON_OVERLAP,
		);
	},
};

export const SmallOverflow: Story = {
	args: { size: "sm", children: "99+" },
};

export const OnIconButtons: Story = {
	args: { className: "ring-accent top-1" },
	render: (args) => (
		<div className="flex gap-2">
			<span className="bg-accent text-accent-foreground relative inline-flex size-8 items-center justify-center rounded-md">
				<InboxIcon className="size-4" />
				<CountBadge
					{...args}
					className={`${args.className} left-[calc(100%-15px)]`}
				>
					7
				</CountBadge>
			</span>
			<span className="bg-accent text-accent-foreground relative inline-flex size-8 items-center justify-center rounded-md">
				<GitPullRequestIcon className="size-4" />
				<CountBadge
					{...args}
					size="sm"
					className={`${args.className} left-[calc(100%-14px)]`}
				>
					2
				</CountBadge>
			</span>
		</div>
	),
};
