import type { Meta, StoryObj } from "@storybook/react-vite";
import { EllipsisIcon } from "lucide-react";
import { Badge } from "./badge";
import { Button } from "./button";
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "./card";

const meta = {
	title: "UI/Card",
	component: Card,
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-foreground">
				<div className="w-96">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Complete: Story = {
	render: (args) => (
		<Card {...args}>
			<CardHeader>
				<CardTitle>fix-login-redirect</CardTitle>
				<CardDescription>
					paradev · Claude Code · 14 files changed
				</CardDescription>
				<CardAction>
					<Badge variant="success">Checks passed</Badge>
				</CardAction>
			</CardHeader>
			<CardContent className="text-sm">
				The agent moved the redirect check into the auth middleware and added a
				test for the expired-session path.
			</CardContent>
			<CardFooter className="gap-2">
				<Button size="sm">Create pull request</Button>
				<Button size="sm" variant="outline">
					View diff
				</Button>
			</CardFooter>
		</Card>
	),
};

export const HeaderOnly: Story = {
	render: (args) => (
		<Card {...args}>
			<CardHeader>
				<CardTitle>No workspaces yet</CardTitle>
				<CardDescription>
					Create a workspace to start an agent on a branch of this project.
				</CardDescription>
			</CardHeader>
		</Card>
	),
};

export const WithActionButton: Story = {
	render: (args) => (
		<Card {...args}>
			<CardHeader>
				<CardTitle>Nightly dependency update</CardTitle>
				<CardDescription>Runs every day at 02:00 UTC</CardDescription>
				<CardAction>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Automation options"
					>
						<EllipsisIcon />
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent className="text-muted-foreground text-sm">
				Last run opened pull request #10534.
			</CardContent>
		</Card>
	),
};

export const DividedSections: Story = {
	render: (args) => (
		<Card {...args}>
			<CardHeader className="border-b">
				<CardTitle>Team plan</CardTitle>
				<CardDescription>8 of 10 seats in use</CardDescription>
			</CardHeader>
			<CardContent>
				<dl className="grid grid-cols-2 gap-y-2 text-sm">
					<dt className="text-muted-foreground">Seats</dt>
					<dd className="text-right tabular-nums">$240.00</dd>
					<dt className="text-muted-foreground">Cloud usage</dt>
					<dd className="text-right tabular-nums">$61.80</dd>
				</dl>
			</CardContent>
			<CardFooter className="justify-between border-t text-sm font-medium">
				<span>Due 1 November</span>
				<span className="tabular-nums">$301.80</span>
			</CardFooter>
		</Card>
	),
};

export const Stat: Story = {
	decorators: [
		(Story) => (
			<div className="w-48">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<Card {...args} className="gap-2 py-4">
			<CardHeader className="px-4">
				<CardDescription>Pull requests merged</CardDescription>
				<CardTitle className="text-2xl tabular-nums">128</CardTitle>
			</CardHeader>
			<CardFooter className="text-muted-foreground px-4 text-xs">
				+12 from last week
			</CardFooter>
		</Card>
	),
};

export const LongText: Story = {
	render: (args) => (
		<Card {...args}>
			<CardHeader>
				<CardTitle className="leading-snug">
					fix-terminal-scroll-position-after-resize-when-the-agent-prints-a-very-long-line-2c0494a6
				</CardTitle>
				<CardDescription>
					northwind-labs/paradev-desktop-and-host-service-monorepo · opened by
					Dana Whitfield from the mobile app
				</CardDescription>
				<CardAction>
					<Badge variant="warning">Review required</Badge>
				</CardAction>
			</CardHeader>
		</Card>
	),
};
