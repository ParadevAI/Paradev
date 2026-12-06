import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ArrowUpRightIcon,
	GitPullRequestIcon,
	LoaderCircleIcon,
	PlusIcon,
} from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { SpinningIcon } from "../../atoms/SpinningIcon";
import { Button } from "./button";

const meta = {
	title: "UI/Button",
	component: Button,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: { children: "Create workspace", onClick: fn() },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

export const Destructive: Story = {
	args: { variant: "destructive", children: "Delete project" },
};

export const Outline: Story = {
	args: { variant: "outline", children: "Open in editor" },
};

export const Secondary: Story = {
	args: { variant: "secondary", children: "View diff" },
};

export const Ghost: Story = {
	args: { variant: "ghost", children: "Cancel" },
};

export const Link: Story = {
	args: { variant: "link", children: "Read the setup guide" },
};

export const Sizes: Story = {
	render: (args) => (
		<div className="flex items-center gap-3">
			<Button {...args} size="xs">
				Extra small
			</Button>
			<Button {...args} size="sm">
				Small
			</Button>
			<Button {...args} size="default">
				Default
			</Button>
			<Button {...args} size="lg">
				Large
			</Button>
		</div>
	),
};

export const IconSizes: Story = {
	args: { variant: "outline" },
	render: (args) => (
		<div className="flex items-center gap-3">
			<Button {...args} size="icon-xs" aria-label="New workspace, extra small">
				<PlusIcon />
			</Button>
			<Button {...args} size="icon-sm" aria-label="New workspace, small">
				<PlusIcon />
			</Button>
			<Button {...args} size="icon" aria-label="New workspace">
				<PlusIcon />
			</Button>
			<Button {...args} size="icon-lg" aria-label="New workspace, large">
				<PlusIcon />
			</Button>
		</div>
	),
};

export const WithIcon: Story = {
	args: {
		children: (
			<>
				<GitPullRequestIcon />
				Create pull request
			</>
		),
	},
};

export const Loading: Story = {
	args: {
		disabled: true,
		children: (
			<>
				<SpinningIcon icon={LoaderCircleIcon} className="size-4" />
				Creating workspace…
			</>
		),
	},
};

export const Disabled: Story = {
	args: { disabled: true },
	play: async ({ canvasElement, args }) => {
		const button = within(canvasElement).getByRole("button");
		await expect(button).toBeDisabled();
		await userEvent.click(button, { pointerEventsCheck: 0 });
		await expect(args.onClick).not.toHaveBeenCalled();
	},
};

export const Invalid: Story = {
	args: {
		variant: "outline",
		"aria-invalid": true,
		children: "Choose a base branch",
	},
	play: async ({ canvasElement }) => {
		const reference = document.createElement("div");
		reference.style.border = "1px solid var(--destructive)";
		canvasElement.append(reference);
		const button = within(canvasElement).getByRole("button");
		await expect(getComputedStyle(button).borderColor).toBe(
			getComputedStyle(reference).borderColor,
		);
		reference.remove();
	},
};

export const AsLink: Story = {
	args: {
		asChild: true,
		variant: "outline",
		onClick: undefined,
		children: (
			<a href="#pull-request">
				View on GitHub
				<ArrowUpRightIcon />
			</a>
		),
	},
};
