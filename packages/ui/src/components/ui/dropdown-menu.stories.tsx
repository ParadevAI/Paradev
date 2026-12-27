import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ArchiveIcon,
	CopyIcon,
	GitBranchIcon,
	GitPullRequestIcon,
	PencilIcon,
	TerminalIcon,
	Trash2Icon,
} from "lucide-react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Button } from "./button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "./dropdown-menu";

const onArchive = fn();

const meta = {
	title: "UI/DropdownMenu",
	component: DropdownMenu,
	decorators: [
		(Story) => (
			<div className="min-h-[420px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DropdownMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<DropdownMenu {...args}>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">Workspace actions</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-60">
				<DropdownMenuLabel>fix/terminal-resize</DropdownMenuLabel>
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuItem>
						<TerminalIcon />
						New terminal
						<DropdownMenuShortcut>⌘T</DropdownMenuShortcut>
					</DropdownMenuItem>
					<DropdownMenuItem>
						<GitPullRequestIcon />
						Create pull request
						<DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
					</DropdownMenuItem>
					<DropdownMenuItem>
						<CopyIcon />
						Copy branch name
					</DropdownMenuItem>
					<DropdownMenuItem disabled>
						<GitBranchIcon />
						Rebase on main
					</DropdownMenuItem>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem>
					<PencilIcon />
					Rename
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={onArchive}>
					<ArchiveIcon />
					Archive
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem variant="destructive">
					<Trash2Icon />
					Delete workspace
					<DropdownMenuShortcut>⌘⌫</DropdownMenuShortcut>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	),
};

export const CheckboxItems: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<DropdownMenu {...args}>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">View</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-56">
				<DropdownMenuLabel inset>Panels</DropdownMenuLabel>
				<DropdownMenuCheckboxItem checked>Changes</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem checked={false}>
					Terminal
				</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem checked disabled>
					Chat
				</DropdownMenuCheckboxItem>
				<DropdownMenuSeparator />
				<DropdownMenuLabel>Sidebar</DropdownMenuLabel>
				<DropdownMenuCheckboxItem checked indicator="end">
					Show archived workspaces
				</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem checked={false} indicator="end">
					Group by project
				</DropdownMenuCheckboxItem>
			</DropdownMenuContent>
		</DropdownMenu>
	),
};

export const RadioItems: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<DropdownMenu {...args}>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">Sort tasks</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-56">
				<DropdownMenuLabel inset>Sort by</DropdownMenuLabel>
				<DropdownMenuRadioGroup value="updated">
					<DropdownMenuRadioItem value="updated">
						Last updated
					</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="created">Created</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="priority">
						Priority
					</DropdownMenuRadioItem>
					<DropdownMenuRadioItem value="assignee" disabled>
						Assignee
					</DropdownMenuRadioItem>
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	),
};

export const Submenu: Story = {
	args: { defaultOpen: true },
	render: (args) => (
		<DropdownMenu {...args}>
			<DropdownMenuTrigger asChild>
				<Button variant="outline">Task actions</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-56">
				<DropdownMenuItem inset>Open task</DropdownMenuItem>
				<DropdownMenuSub>
					<DropdownMenuSubTrigger inset>Start agent</DropdownMenuSubTrigger>
					<DropdownMenuSubContent className="w-44">
						<DropdownMenuItem>Claude Code</DropdownMenuItem>
						<DropdownMenuItem>Codex</DropdownMenuItem>
						<DropdownMenuItem>Gemini CLI</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem>Manage agents…</DropdownMenuItem>
					</DropdownMenuSubContent>
				</DropdownMenuSub>
				<DropdownMenuSub>
					<DropdownMenuSubTrigger inset>Move to project</DropdownMenuSubTrigger>
					<DropdownMenuSubContent>
						<DropdownMenuItem>paradev</DropdownMenuItem>
						<DropdownMenuItem>docs-site</DropdownMenuItem>
					</DropdownMenuSubContent>
				</DropdownMenuSub>
				<DropdownMenuSeparator />
				<DropdownMenuItem inset variant="destructive">
					Delete task
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	),
	play: async () => {
		const body = within(document.body);
		await userEvent.click(
			await body.findByRole("menuitem", { name: "Start agent" }),
		);
		await waitFor(() =>
			expect(body.getByRole("menuitem", { name: "Codex" })).toBeVisible(),
		);
	},
};

export const SelectsItem: Story = {
	render: Default.render,
	play: async ({ canvasElement }) => {
		onArchive.mockClear();
		const body = within(document.body);
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Workspace actions" }),
		);
		await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
		await userEvent.click(body.getByRole("menuitem", { name: "Archive" }));
		await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
		await expect(onArchive).toHaveBeenCalledTimes(1);
	},
};
