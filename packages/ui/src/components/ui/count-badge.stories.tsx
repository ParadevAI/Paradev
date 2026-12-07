import type { Meta, StoryObj } from "@storybook/react-vite";
import { BellIcon, GitPullRequestIcon, InboxIcon } from "lucide-react";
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

export const Overflow: Story = { args: { children: "99+" } };

export const SmallOverflow: Story = {
	args: { size: "sm", children: "99+" },
};

export const OnIconButtons: Story = {
	args: { className: "ring-accent top-1 right-1" },
	render: (args) => (
		<div className="flex gap-2">
			<span className="bg-accent text-accent-foreground relative inline-flex size-8 items-center justify-center rounded-md">
				<InboxIcon className="size-4" />
				<CountBadge {...args}>7</CountBadge>
			</span>
			<span className="bg-accent text-accent-foreground relative inline-flex size-8 items-center justify-center rounded-md">
				<GitPullRequestIcon className="size-4" />
				<CountBadge {...args} size="sm">
					2
				</CountBadge>
			</span>
		</div>
	),
};
