import type { Meta, StoryObj } from "@storybook/react-vite";
import { FolderGitIcon, GitPullRequestIcon, SearchIcon } from "lucide-react";
import { Avatar, AvatarFallback } from "./avatar";
import { Button } from "./button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "./empty";
import { Input } from "./input";

const meta = {
	title: "UI/Empty",
	component: Empty,
	decorators: [
		(Story) => (
			<div className="flex min-h-[480px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Empty>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	render: (args) => (
		<Empty {...args}>
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<FolderGitIcon />
				</EmptyMedia>
				<EmptyTitle>No projects yet</EmptyTitle>
				<EmptyDescription>
					Add a git repository to start running agents in workspaces.
				</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<div className="flex gap-2">
					<Button>Add project</Button>
					<Button variant="outline">Clone from GitHub</Button>
				</div>
			</EmptyContent>
		</Empty>
	),
};

export const Outlined: Story = {
	args: { className: "border" },
	render: (args) => (
		<Empty {...args}>
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<GitPullRequestIcon />
				</EmptyMedia>
				<EmptyTitle>No open pull requests</EmptyTitle>
				<EmptyDescription>
					Pull requests from your workspaces show here.{" "}
					<a href="#closed">View closed pull requests</a>
				</EmptyDescription>
			</EmptyHeader>
		</Empty>
	),
};

export const DefaultMedia: Story = {
	render: (args) => (
		<Empty {...args}>
			<EmptyHeader>
				<EmptyMedia>
					<div className="flex -space-x-2">
						<Avatar className="size-10 border-2 border-background">
							<AvatarFallback>KH</AvatarFallback>
						</Avatar>
						<Avatar className="size-10 border-2 border-background">
							<AvatarFallback>AS</AvatarFallback>
						</Avatar>
						<Avatar className="size-10 border-2 border-background">
							<AvatarFallback>JM</AvatarFallback>
						</Avatar>
					</div>
				</EmptyMedia>
				<EmptyTitle>Invite your team</EmptyTitle>
				<EmptyDescription>
					Members can see the tasks and workspaces of this organization.
				</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<Button size="sm">Invite members</Button>
			</EmptyContent>
		</Empty>
	),
};

export const NoSearchResults: Story = {
	render: (args) => (
		<Empty {...args}>
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<SearchIcon />
				</EmptyMedia>
				<EmptyTitle>No tasks match "flaky terminal test"</EmptyTitle>
				<EmptyDescription>
					Try a shorter search or clear the status filter.
				</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				<Input aria-label="Search tasks" defaultValue="flaky terminal test" />
				<Button variant="link" size="sm">
					Clear filters
				</Button>
			</EmptyContent>
		</Empty>
	),
};

export const TitleOnly: Story = {
	render: (args) => (
		<Empty {...args}>
			<EmptyHeader>
				<EmptyTitle>No changes in this workspace</EmptyTitle>
			</EmptyHeader>
		</Empty>
	),
};
