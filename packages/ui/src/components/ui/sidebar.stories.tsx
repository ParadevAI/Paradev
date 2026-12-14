import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	BotIcon,
	CircleCheckIcon,
	FolderGitIcon,
	GitPullRequestIcon,
	MoreHorizontalIcon,
	PlusIcon,
	SettingsIcon,
} from "lucide-react";
import type { ComponentProps } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupAction,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarInput,
	SidebarInset,
	SidebarMenu,
	SidebarMenuAction,
	SidebarMenuBadge,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
	SidebarProvider,
	SidebarRail,
	SidebarSeparator,
	SidebarTrigger,
} from "./sidebar";

const navigation = [
	{ label: "Tasks", icon: CircleCheckIcon, count: 12 },
	{ label: "Pull requests", icon: GitPullRequestIcon, count: 4 },
	{ label: "Automations", icon: BotIcon },
];

const workspaces = [
	{ name: "Fix terminal resize", active: true },
	{ name: "Cloud restart and unarchive", active: false },
	{ name: "Usage overage copy", active: false },
];

function AppSidebar(props: ComponentProps<typeof Sidebar>) {
	return (
		<Sidebar {...props}>
			<SidebarHeader>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton size="lg" tooltip="Northwind Labs">
							<span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary font-semibold text-sidebar-primary-foreground text-xs">
								NL
							</span>
							<span className="grid leading-tight">
								<span className="font-medium">Northwind Labs</span>
								<span className="text-xs opacity-70">Team plan</span>
							</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
				<SidebarInput
					aria-label="Search workspaces"
					placeholder="Search workspaces"
					className="group-data-[collapsible=icon]:hidden"
				/>
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarGroupContent>
						<SidebarMenu>
							{navigation.map((item) => (
								<SidebarMenuItem key={item.label}>
									<SidebarMenuButton tooltip={item.label}>
										<item.icon />
										<span>{item.label}</span>
									</SidebarMenuButton>
									{item.count && (
										<SidebarMenuBadge>{item.count}</SidebarMenuBadge>
									)}
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
				<SidebarSeparator />
				<SidebarGroup>
					<SidebarGroupLabel>Projects</SidebarGroupLabel>
					<SidebarGroupAction aria-label="Add project">
						<PlusIcon />
					</SidebarGroupAction>
					<SidebarGroupContent>
						<SidebarMenu>
							<SidebarMenuItem>
								<SidebarMenuButton tooltip="paradev">
									<FolderGitIcon />
									<span>paradev</span>
								</SidebarMenuButton>
								<SidebarMenuAction aria-label="Project actions" showOnHover>
									<MoreHorizontalIcon />
								</SidebarMenuAction>
								<SidebarMenuSub>
									{workspaces.map((workspace) => (
										<SidebarMenuSubItem key={workspace.name}>
											<SidebarMenuSubButton
												href="#"
												isActive={workspace.active}
											>
												<span>{workspace.name}</span>
											</SidebarMenuSubButton>
										</SidebarMenuSubItem>
									))}
								</SidebarMenuSub>
							</SidebarMenuItem>
							<SidebarMenuItem>
								<SidebarMenuButton tooltip="marketing-site">
									<FolderGitIcon />
									<span>marketing-site</span>
								</SidebarMenuButton>
								<SidebarMenuSub>
									<SidebarMenuSubItem>
										<SidebarMenuSubButton href="#" size="sm">
											<span>Compare pages refresh</span>
										</SidebarMenuSubButton>
									</SidebarMenuSubItem>
								</SidebarMenuSub>
							</SidebarMenuItem>
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
			</SidebarContent>
			<SidebarFooter>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton tooltip="Settings">
							<SettingsIcon />
							<span>Settings</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}

function Shell({
	defaultOpen = true,
	...sidebarProps
}: ComponentProps<typeof Sidebar> & { defaultOpen?: boolean }) {
	const sidebar = <AppSidebar {...sidebarProps} />;
	const onRight = sidebarProps.side === "right";
	return (
		<SidebarProvider defaultOpen={defaultOpen}>
			{!onRight && sidebar}
			<SidebarInset>
				<header className="flex h-12 items-center gap-2 border-b px-4">
					<SidebarTrigger />
					<span className="font-medium text-sm">Fix terminal resize</span>
				</header>
				<div className="p-4 text-muted-foreground text-sm">
					Claude Code is running on fix/terminal-resize.
				</div>
			</SidebarInset>
			{onRight && sidebar}
		</SidebarProvider>
	);
}

const meta = {
	title: "UI/Sidebar",
	component: Sidebar,
	decorators: [
		(Story) => (
			<div className="bg-background text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => <Shell {...args} />,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const CollapsedToIcons: Story = {
	args: { collapsible: "icon" },
	render: (args) => <Shell {...args} defaultOpen={false} />,
};

export const CollapsedOffCanvas: Story = {
	render: (args) => <Shell {...args} defaultOpen={false} />,
};

export const Floating: Story = { args: { variant: "floating" } };

export const Inset: Story = { args: { variant: "inset" } };

export const RightSide: Story = { args: { side: "right" } };

export const NotCollapsible: Story = {
	args: { collapsible: "none", className: "h-svh" },
};

export const ToggledByTrigger: Story = {
	args: { collapsible: "icon" },
	play: async ({ canvasElement }) => {
		const sidebar = canvasElement.querySelector('[data-slot="sidebar"]');
		await expect(sidebar).toHaveAttribute("data-state", "expanded");
		await expect(
			within(canvasElement).getAllByRole("button", { name: "Toggle Sidebar" }),
		).toHaveLength(2);
		await userEvent.click(
			within(within(canvasElement).getByRole("banner")).getByRole("button", {
				name: "Toggle Sidebar",
			}),
		);
		await waitFor(() =>
			expect(sidebar).toHaveAttribute("data-state", "collapsed"),
		);
	},
};

export const MenuButtonStates: Story = {
	args: { collapsible: "none" },
	render: (args) => (
		<SidebarProvider>
			<Sidebar {...args}>
				<SidebarContent>
					<SidebarGroup>
						<SidebarGroupLabel>Sizes</SidebarGroupLabel>
						<SidebarMenu>
							<SidebarMenuItem>
								<SidebarMenuButton size="sm">
									<FolderGitIcon />
									<span>Small workspace row</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
							<SidebarMenuItem>
								<SidebarMenuButton>
									<FolderGitIcon />
									<span>Default workspace row</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
							<SidebarMenuItem>
								<SidebarMenuButton size="lg">
									<FolderGitIcon />
									<span>Large workspace row</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
						</SidebarMenu>
					</SidebarGroup>
					<SidebarGroup>
						<SidebarGroupLabel>States</SidebarGroupLabel>
						<SidebarMenu>
							<SidebarMenuItem>
								<SidebarMenuButton isActive>
									<GitPullRequestIcon />
									<span>Active pull request</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
							<SidebarMenuItem>
								<SidebarMenuButton variant="outline">
									<PlusIcon />
									<span>New workspace</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
							<SidebarMenuItem>
								<SidebarMenuButton disabled>
									<BotIcon />
									<span>Automations (admins only)</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
							<SidebarMenuItem>
								<SidebarMenuButton>
									<CircleCheckIcon />
									<span>
										Investigate the host service memory growth on large
										repositories
									</span>
								</SidebarMenuButton>
								<SidebarMenuAction aria-label="Task actions">
									<MoreHorizontalIcon />
								</SidebarMenuAction>
							</SidebarMenuItem>
						</SidebarMenu>
					</SidebarGroup>
				</SidebarContent>
			</Sidebar>
		</SidebarProvider>
	),
};
