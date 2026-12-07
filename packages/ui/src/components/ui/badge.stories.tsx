import type { Meta, StoryObj } from "@storybook/react-vite";
import { CheckIcon, GitPullRequestIcon } from "lucide-react";
import { Badge } from "./badge";

const meta = {
	title: "UI/Badge",
	component: Badge,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: { children: "Pro" },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Secondary: Story = {
	args: { variant: "secondary", children: "Draft" },
};

export const Destructive: Story = {
	args: { variant: "destructive", children: "Checks failed" },
};

export const Outline: Story = {
	args: { variant: "outline", children: "main" },
};

export const Success: Story = {
	args: { variant: "success", children: "Merged" },
};

export const Warning: Story = {
	args: { variant: "warning", children: "Review required" },
};

export const Box: Story = {
	args: { variant: "box", children: "Beta" },
};

export const WithIcon: Story = {
	args: {
		variant: "success",
		children: (
			<>
				<CheckIcon />9 checks passed
			</>
		),
	},
};

export const AsLink: Story = {
	args: {
		asChild: true,
		variant: "outline",
		children: (
			<a href="#pull-request">
				<GitPullRequestIcon />
				#10556
			</a>
		),
	},
};

export const Invalid: Story = {
	args: {
		variant: "outline",
		"aria-invalid": true,
		children: "branch name taken",
	},
};
