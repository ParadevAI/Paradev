import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ProjectGroupHeaderView } from "./ProjectGroupHeaderView";

const meta = {
	component: ProjectGroupHeaderView,
	decorators: [
		(Story) => (
			<div className="w-64 bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		groupName: "Client work",
		isCollapsed: false,
		isDropTarget: false,
		canCreateGroup: true,
		onToggleCollapse: fn(),
		onRename: fn(),
		onCreateGroup: fn(),
		onRemove: fn(),
	},
} satisfies Meta<typeof ProjectGroupHeaderView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = {
	args: { isCollapsed: true },
};

export const ProjectDraggedOver: Story = {
	args: { isDropTarget: true },
};

export const LongName: Story = {
	args: { groupName: "Agency retainers and one-off client experiments 2026" },
};

export const MenuOpen: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Options for Client work",
			}),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
		await expect(args.onToggleCollapse).not.toHaveBeenCalled();
	},
};

export const AtSectionLimit: Story = {
	args: { canCreateGroup: false },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Options for Client work",
			}),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("menuitem", { name: "New section" }),
			).toHaveAttribute("aria-disabled", "true"),
		);
	},
};

export const EscapeReturnsFocusToTheMenuButton: Story = {
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "Options for Client work",
		});
		await userEvent.click(trigger);
		await waitFor(() =>
			expect(within(document.body).getByRole("menu")).toBeVisible(),
		);
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(trigger).toHaveFocus());
	},
};
