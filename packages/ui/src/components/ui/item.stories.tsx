import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ChevronRightIcon,
	FolderGitIcon,
	GitPullRequestIcon,
	ShieldAlertIcon,
} from "lucide-react";
import { Fragment } from "react";
import { expect, within } from "storybook/test";
import { Avatar, AvatarFallback } from "./avatar";
import { Badge } from "./badge";
import { Button } from "./button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemFooter,
	ItemGroup,
	ItemHeader,
	ItemMedia,
	ItemSeparator,
	ItemTitle,
} from "./item";

const PROJECT_THUMBNAIL = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#4f46e5"/><path d="M10 28 20 10l10 18z" fill="#c7d2fe"/></svg>',
)}`;

const MEMBERS = [
	{
		initials: "KH",
		name: "Kiet Ho",
		email: "kiet@northwind.dev",
		role: "Owner",
	},
	{
		initials: "AS",
		name: "Avery Santos",
		email: "avery@northwind.dev",
		role: "Admin",
	},
	{
		initials: "JM",
		name: "Jun Mori",
		email: "jun@northwind.dev",
		role: "Member",
	},
];

const meta = {
	title: "UI/Item",
	component: Item,
	decorators: [
		(Story) => (
			<div className="w-[520px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<Item {...args}>
			<ItemMedia variant="icon">
				<FolderGitIcon />
			</ItemMedia>
			<ItemContent>
				<ItemTitle>paradev</ItemTitle>
				<ItemDescription>
					4 workspaces · last agent run 2 hours ago
				</ItemDescription>
			</ItemContent>
			<ItemActions>
				<Button variant="outline" size="sm">
					Open
				</Button>
			</ItemActions>
		</Item>
	),
} satisfies Meta<typeof Item>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Outline: Story = { args: { variant: "outline" } };

export const Muted: Story = { args: { variant: "muted" } };

export const Small: Story = { args: { variant: "outline", size: "sm" } };

export const ImageMedia: Story = {
	args: { variant: "outline" },
	render: (args) => (
		<Item {...args}>
			<ItemMedia variant="image">
				<img src={PROJECT_THUMBNAIL} alt="" />
			</ItemMedia>
			<ItemContent>
				<ItemTitle>docs-site</ItemTitle>
				<ItemDescription>github.com/northwind/docs-site</ItemDescription>
			</ItemContent>
		</Item>
	),
};

export const LongDescription: Story = {
	args: { variant: "outline" },
	render: (args) => (
		<Item {...args}>
			<ItemMedia>
				<ShieldAlertIcon className="size-5" />
			</ItemMedia>
			<ItemContent>
				<ItemTitle>
					Agent needs permission
					<Badge variant="secondary">Blocked</Badge>
				</ItemTitle>
				<ItemDescription>
					Claude Code wants to run "git push --force-with-lease origin
					fix/terminal-resize" in the workspace Fix terminal resize. The
					description stops after two lines, so this last sentence is cut off
					with an ellipsis and never shows in full.
				</ItemDescription>
			</ItemContent>
			<ItemActions>
				<Button variant="outline" size="sm">
					Deny
				</Button>
				<Button size="sm">Allow</Button>
			</ItemActions>
		</Item>
	),
};

export const AsLink: Story = {
	args: { variant: "outline", size: "sm", asChild: true },
	render: (args) => (
		<Item {...args}>
			<a href="#pull-request">
				<ItemMedia>
					<GitPullRequestIcon className="size-4" />
				</ItemMedia>
				<ItemContent>
					<ItemTitle>Fix terminal resize after sidebar closes</ItemTitle>
				</ItemContent>
				<ItemActions>
					<ChevronRightIcon className="size-4" />
				</ItemActions>
			</a>
		</Item>
	),
};

export const HeaderAndFooter: Story = {
	args: { variant: "outline" },
	render: (args) => (
		<Item {...args}>
			<ItemHeader>
				<span className="text-muted-foreground text-xs">
					Pull request #10412
				</span>
				<Badge variant="outline">Checks passed</Badge>
			</ItemHeader>
			<ItemContent>
				<ItemTitle>Fix terminal resize after sidebar closes</ItemTitle>
				<ItemDescription>fix/terminal-resize into main</ItemDescription>
			</ItemContent>
			<ItemFooter>
				<span className="text-muted-foreground text-xs">+101 -18</span>
				<Button size="sm">Merge</Button>
			</ItemFooter>
		</Item>
	),
};

export const Group: Story = {
	render: () => (
		<ItemGroup>
			{MEMBERS.map((member, index) => (
				<Fragment key={member.email}>
					{index > 0 && <ItemSeparator />}
					<Item>
						<ItemMedia>
							<Avatar>
								<AvatarFallback>{member.initials}</AvatarFallback>
							</Avatar>
						</ItemMedia>
						<ItemContent>
							<ItemTitle>{member.name}</ItemTitle>
							<ItemDescription>{member.email}</ItemDescription>
						</ItemContent>
						<ItemActions>
							<Badge variant="secondary">{member.role}</Badge>
						</ItemActions>
					</Item>
				</Fragment>
			))}
		</ItemGroup>
	),
	play: async ({ canvasElement }) => {
		const list = within(canvasElement).getByRole("list");
		await expect(within(list).getAllByRole("listitem")).toHaveLength(
			MEMBERS.length,
		);
	},
};
