import type { Meta, StoryObj } from "@storybook/react-vite";
import { GitPullRequestIcon } from "lucide-react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { Avatar, AvatarFallback } from "./avatar";
import { Button } from "./button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "./hover-card";

const meta = {
	title: "UI/HoverCard",
	component: HoverCard,
	decorators: [
		(Story) => (
			<div className="flex min-h-[360px] items-center justify-center bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof HoverCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const PullRequestSummary = () => (
	<div className="flex gap-3">
		<GitPullRequestIcon className="mt-0.5 size-4 shrink-0 text-emerald-500" />
		<div className="grid gap-1">
			<p className="text-sm font-medium">Fix terminal resize after sidebar</p>
			<p className="text-muted-foreground text-xs">
				#10412 · fix/terminal-resize into main
			</p>
			<p className="text-muted-foreground text-xs">
				3 files changed · 12 checks passed
			</p>
		</div>
	</div>
);

export const Default: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<HoverCard {...args}>
			<HoverCardTrigger asChild>
				<Button variant="link">#10412</Button>
			</HoverCardTrigger>
			<HoverCardContent className="w-80">
				<PullRequestSummary />
			</HoverCardContent>
		</HoverCard>
	),
};

export const AlignStart: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<HoverCard {...args}>
			<HoverCardTrigger asChild>
				<Button variant="link">@kiet</Button>
			</HoverCardTrigger>
			<HoverCardContent align="start">
				<div className="flex items-center gap-3">
					<Avatar>
						<AvatarFallback>KH</AvatarFallback>
					</Avatar>
					<div className="grid gap-0.5">
						<p className="text-sm font-medium">Kiet Ho</p>
						<p className="text-muted-foreground text-xs">
							Owner · 6 active workspaces
						</p>
					</div>
				</div>
			</HoverCardContent>
		</HoverCard>
	),
};

export const SideTop: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<HoverCard {...args}>
			<HoverCardTrigger asChild>
				<Button variant="link">#10412</Button>
			</HoverCardTrigger>
			<HoverCardContent side="top" align="end" className="w-80">
				<PullRequestSummary />
			</HoverCardContent>
		</HoverCard>
	),
};

export const OpensOnHover: Story = {
	args: { openDelay: 0, closeDelay: 0 },
	render: Default.render,
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "#10412",
		});
		await userEvent.hover(trigger);
		await waitFor(() =>
			expect(
				within(document.body).getByText("Fix terminal resize after sidebar"),
			).toBeVisible(),
		);
	},
};
