import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	Menubar,
	MenubarCheckboxItem,
	MenubarContent,
	MenubarGroup,
	MenubarItem,
	MenubarLabel,
	MenubarMenu,
	MenubarRadioGroup,
	MenubarRadioItem,
	MenubarSeparator,
	MenubarShortcut,
	MenubarSub,
	MenubarSubContent,
	MenubarSubTrigger,
	MenubarTrigger,
} from "./menubar";

const meta = {
	title: "UI/Menubar",
	component: Menubar,
	args: { onValueChange: fn() },
	decorators: [
		(Story) => (
			<div className="flex h-[420px] items-start bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<Menubar {...args}>
			<MenubarMenu value="workspace">
				<MenubarTrigger>Workspace</MenubarTrigger>
				<MenubarContent>
					<MenubarItem>
						New workspace <MenubarShortcut>⌘N</MenubarShortcut>
					</MenubarItem>
					<MenubarItem>
						Open in editor <MenubarShortcut>⌘O</MenubarShortcut>
					</MenubarItem>
					<MenubarSub>
						<MenubarSubTrigger>Start agent</MenubarSubTrigger>
						<MenubarSubContent>
							<MenubarItem>Claude Code</MenubarItem>
							<MenubarItem>Codex</MenubarItem>
							<MenubarItem>Gemini CLI</MenubarItem>
						</MenubarSubContent>
					</MenubarSub>
					<MenubarSeparator />
					<MenubarItem disabled>
						Create pull request <MenubarShortcut>⇧⌘P</MenubarShortcut>
					</MenubarItem>
					<MenubarSeparator />
					<MenubarItem variant="destructive">Archive workspace</MenubarItem>
				</MenubarContent>
			</MenubarMenu>
			<MenubarMenu value="view">
				<MenubarTrigger>View</MenubarTrigger>
				<MenubarContent>
					<MenubarCheckboxItem checked>Show sidebar</MenubarCheckboxItem>
					<MenubarCheckboxItem>Show changes panel</MenubarCheckboxItem>
					<MenubarCheckboxItem disabled>Show browser pane</MenubarCheckboxItem>
					<MenubarSeparator />
					<MenubarLabel inset>Group workspaces by</MenubarLabel>
					<MenubarRadioGroup value="project">
						<MenubarRadioItem value="project">Project</MenubarRadioItem>
						<MenubarRadioItem value="status">Status</MenubarRadioItem>
						<MenubarRadioItem value="tag">Tag</MenubarRadioItem>
					</MenubarRadioGroup>
					<MenubarSeparator />
					<MenubarItem inset>
						Reload window <MenubarShortcut>⌘R</MenubarShortcut>
					</MenubarItem>
				</MenubarContent>
			</MenubarMenu>
			<MenubarMenu value="tasks">
				<MenubarTrigger>Tasks</MenubarTrigger>
				<MenubarContent>
					<MenubarGroup>
						<MenubarLabel>Assigned to you</MenubarLabel>
						<MenubarItem>Fix the flaky terminal resize test</MenubarItem>
						<MenubarItem>Add retry to the cloud boot check</MenubarItem>
					</MenubarGroup>
					<MenubarSeparator />
					<MenubarItem>View all tasks</MenubarItem>
				</MenubarContent>
			</MenubarMenu>
		</Menubar>
	),
} satisfies Meta<typeof Menubar>;

export default meta;
type Story = StoryObj<typeof meta>;

const menuIsOpen: Story["play"] = async () => {
	await waitFor(() =>
		expect(within(document.body).getByRole("menu")).toBeVisible(),
	);
};

export const Closed: Story = {};

export const ItemsOpen: Story = {
	args: { defaultValue: "workspace" },
	play: menuIsOpen,
};

export const CheckboxAndRadioOpen: Story = {
	args: { defaultValue: "view" },
	play: menuIsOpen,
};

export const GroupWithLabelOpen: Story = {
	args: { defaultValue: "tasks" },
	play: menuIsOpen,
};

export const SubmenuOpen: Story = {
	play: async ({ canvasElement }) => {
		const body = within(document.body);
		await userEvent.click(
			within(canvasElement).getByRole("menuitem", { name: "Workspace" }),
		);
		await userEvent.click(
			await body.findByRole("menuitem", { name: "Start agent" }),
		);
		await waitFor(() =>
			expect(body.getByRole("menuitem", { name: "Codex" })).toBeVisible(),
		);
	},
};
