import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileDiffIcon, GitPullRequestIcon, TerminalIcon } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

const meta = {
	title: "UI/Tabs",
	component: Tabs,
	args: { defaultValue: "changes", onValueChange: fn() },
	decorators: [
		(Story) => (
			<div className="w-[32rem] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

function Panels() {
	return (
		<>
			<TabsContent value="changes" className="text-sm text-muted-foreground">
				12 files changed in this workspace.
			</TabsContent>
			<TabsContent value="terminal" className="text-sm text-muted-foreground">
				The dev server runs on port 3000.
			</TabsContent>
			<TabsContent
				value="pull-request"
				className="text-sm text-muted-foreground"
			>
				Pull request #4821 has 2 approvals and all checks pass.
			</TabsContent>
		</>
	);
}

export const Default: Story = {
	render: (args) => (
		<Tabs {...args}>
			<TabsList>
				<TabsTrigger value="changes">Changes</TabsTrigger>
				<TabsTrigger value="terminal">Terminal</TabsTrigger>
				<TabsTrigger value="pull-request">Pull request</TabsTrigger>
			</TabsList>
			<Panels />
		</Tabs>
	),
};

export const WithIcons: Story = {
	render: (args) => (
		<Tabs {...args}>
			<TabsList>
				<TabsTrigger value="changes">
					<FileDiffIcon />
					Changes
				</TabsTrigger>
				<TabsTrigger value="terminal">
					<TerminalIcon />
					Terminal
				</TabsTrigger>
				<TabsTrigger value="pull-request">
					<GitPullRequestIcon />
					Pull request
				</TabsTrigger>
			</TabsList>
			<Panels />
		</Tabs>
	),
};

export const DisabledTab: Story = {
	render: (args) => (
		<Tabs {...args}>
			<TabsList>
				<TabsTrigger value="changes">Changes</TabsTrigger>
				<TabsTrigger value="terminal">Terminal</TabsTrigger>
				<TabsTrigger value="pull-request" disabled>
					Pull request
				</TabsTrigger>
			</TabsList>
			<Panels />
		</Tabs>
	),
};

export const FullWidth: Story = {
	render: (args) => (
		<Tabs {...args}>
			<TabsList className="w-full">
				<TabsTrigger value="changes">Changes</TabsTrigger>
				<TabsTrigger value="terminal">Terminal</TabsTrigger>
				<TabsTrigger value="pull-request">Pull request</TabsTrigger>
			</TabsList>
			<Panels />
		</Tabs>
	),
};

export const KeyboardNavigation: Story = {
	...Default,
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("tab", { name: "Changes" }));
		await userEvent.keyboard("{ArrowRight}{ArrowRight}");
		await expect(
			canvas.getByRole("tab", { name: "Pull request" }),
		).toHaveAttribute("aria-selected", "true");
		await expect(canvas.getByRole("tabpanel")).toHaveTextContent(
			"Pull request #4821",
		);
		await expect(args.onValueChange).toHaveBeenLastCalledWith("pull-request");
	},
};
