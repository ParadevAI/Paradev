import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	ArchiveIcon,
	CopyIcon,
	ExternalLinkIcon,
	GitPullRequestIcon,
	PencilIcon,
	Trash2Icon,
} from "lucide-react";
import type { ReactNode } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	ContextMenu,
	ContextMenuCheckboxItem,
	ContextMenuContent,
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuLabel,
	ContextMenuRadioGroup,
	ContextMenuRadioItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "./context-menu";

const TRIGGER_TEXT = "fix-login-redirect";

function Target({ children }: { children: ReactNode }) {
	return (
		<>
			<ContextMenuTrigger className="flex h-24 w-72 items-center justify-center rounded-md border border-dashed text-sm">
				{TRIGGER_TEXT}
			</ContextMenuTrigger>
			{children}
		</>
	);
}

async function openMenu(canvasElement: HTMLElement) {
	const trigger = within(canvasElement).getByText(TRIGGER_TEXT);
	const box = trigger.getBoundingClientRect();
	await userEvent.pointer({
		keys: "[MouseRight]",
		target: trigger,
		coords: { clientX: box.left + 40, clientY: box.top + 40 },
	});
	const menu = await within(document.body).findByRole("menu");
	await waitFor(() => expect(menu).toBeVisible());
	return menu;
}

const meta = {
	title: "UI/ContextMenu",
	component: ContextMenu,
	decorators: [
		(Story) => (
			<div className="bg-background min-h-screen p-8 text-foreground">
				<Story />
			</div>
		),
	],
	args: { onOpenChange: fn() },
} satisfies Meta<typeof ContextMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
	render: (args) => (
		<ContextMenu {...args}>
			<Target>
				<ContextMenuContent className="w-60">
					<ContextMenuItem>
						<ExternalLinkIcon />
						Open in editor
						<ContextMenuShortcut>⌘O</ContextMenuShortcut>
					</ContextMenuItem>
					<ContextMenuItem>
						<PencilIcon />
						Rename
					</ContextMenuItem>
					<ContextMenuItem>
						<CopyIcon />
						Copy branch name
						<ContextMenuShortcut>⇧⌘C</ContextMenuShortcut>
					</ContextMenuItem>
					<ContextMenuItem disabled>
						<GitPullRequestIcon />
						View pull request
					</ContextMenuItem>
					<ContextMenuSeparator />
					<ContextMenuItem>
						<ArchiveIcon />
						Archive
					</ContextMenuItem>
					<ContextMenuItem variant="destructive">
						<Trash2Icon />
						Delete workspace
						<ContextMenuShortcut>⌘⌫</ContextMenuShortcut>
					</ContextMenuItem>
				</ContextMenuContent>
			</Target>
		</ContextMenu>
	),
	play: async ({ canvasElement, args }) => {
		const menu = await openMenu(canvasElement);
		await expect(within(menu).getAllByRole("menuitem")).toHaveLength(6);
		await expect(
			within(menu).getByRole("menuitem", { name: "View pull request" }),
		).toHaveAttribute("aria-disabled", "true");
		await expect(args.onOpenChange).toHaveBeenCalledWith(true);
	},
};

export const CheckboxesAndRadios: Story = {
	render: (args) => (
		<ContextMenu {...args}>
			<Target>
				<ContextMenuContent className="w-56">
					<ContextMenuLabel inset>Show in sidebar</ContextMenuLabel>
					<ContextMenuCheckboxItem checked>Branch name</ContextMenuCheckboxItem>
					<ContextMenuCheckboxItem checked={false}>
						Pull request status
					</ContextMenuCheckboxItem>
					<ContextMenuCheckboxItem checked disabled>
						Agent status
					</ContextMenuCheckboxItem>
					<ContextMenuSeparator />
					<ContextMenuLabel inset>Sort workspaces by</ContextMenuLabel>
					<ContextMenuRadioGroup value="activity">
						<ContextMenuRadioItem value="activity">
							Last activity
						</ContextMenuRadioItem>
						<ContextMenuRadioItem value="created">Created</ContextMenuRadioItem>
						<ContextMenuRadioItem value="name">Name</ContextMenuRadioItem>
					</ContextMenuRadioGroup>
				</ContextMenuContent>
			</Target>
		</ContextMenu>
	),
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(
			within(menu).getByRole("menuitemradio", { name: "Last activity" }),
		).toBeChecked();
		await expect(
			within(menu).getByRole("menuitemcheckbox", {
				name: "Pull request status",
			}),
		).not.toBeChecked();
	},
};

export const Submenu: Story = {
	render: (args) => (
		<ContextMenu {...args}>
			<Target>
				<ContextMenuContent className="w-56">
					<ContextMenuItem>Open in editor</ContextMenuItem>
					<ContextMenuSub>
						<ContextMenuSubTrigger>Move to project</ContextMenuSubTrigger>
						<ContextMenuSubContent className="w-48">
							<ContextMenuItem>paradev</ContextMenuItem>
							<ContextMenuItem>paradev-docs</ContextMenuItem>
							<ContextMenuItem>billing-service</ContextMenuItem>
							<ContextMenuSeparator />
							<ContextMenuItem>New project…</ContextMenuItem>
						</ContextMenuSubContent>
					</ContextMenuSub>
					<ContextMenuSeparator />
					<ContextMenuItem variant="destructive">
						Delete workspace
					</ContextMenuItem>
				</ContextMenuContent>
			</Target>
		</ContextMenu>
	),
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Move to project" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("menuitem", {
					name: "billing-service",
				}),
			).toBeVisible(),
		);
	},
};

export const InsetGroups: Story = {
	render: (args) => (
		<ContextMenu {...args}>
			<Target>
				<ContextMenuContent className="w-56">
					<ContextMenuGroup>
						<ContextMenuLabel inset>Workspace</ContextMenuLabel>
						<ContextMenuItem inset>Rename</ContextMenuItem>
						<ContextMenuItem inset>Duplicate</ContextMenuItem>
						<ContextMenuSub>
							<ContextMenuSubTrigger inset>Add tag</ContextMenuSubTrigger>
							<ContextMenuSubContent>
								<ContextMenuItem>automation</ContextMenuItem>
								<ContextMenuItem>release</ContextMenuItem>
							</ContextMenuSubContent>
						</ContextMenuSub>
					</ContextMenuGroup>
					<ContextMenuSeparator />
					<ContextMenuGroup>
						<ContextMenuLabel inset>Agent</ContextMenuLabel>
						<ContextMenuCheckboxItem checked>
							Notify me when it stops
						</ContextMenuCheckboxItem>
						<ContextMenuItem inset variant="destructive">
							Stop agent
						</ContextMenuItem>
					</ContextMenuGroup>
				</ContextMenuContent>
			</Target>
		</ContextMenu>
	),
	play: async ({ canvasElement }) => {
		const menu = await openMenu(canvasElement);
		await expect(within(menu).getAllByRole("group")).toHaveLength(2);
	},
};

export const DisabledTrigger: Story = {
	render: (args) => (
		<ContextMenu {...args}>
			<ContextMenuTrigger
				disabled
				className="text-muted-foreground flex h-24 w-72 items-center justify-center rounded-md border border-dashed text-sm"
			>
				{TRIGGER_TEXT}
			</ContextMenuTrigger>
			<ContextMenuContent>
				<ContextMenuItem>Rename</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	),
	play: async ({ canvasElement, args }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByText(TRIGGER_TEXT),
		});
		await expect(within(document.body).queryByRole("menu")).toBeNull();
		await expect(args.onOpenChange).not.toHaveBeenCalled();
	},
};
