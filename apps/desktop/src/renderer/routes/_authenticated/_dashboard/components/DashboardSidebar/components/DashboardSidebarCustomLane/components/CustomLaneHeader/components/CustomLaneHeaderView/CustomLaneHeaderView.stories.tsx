import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusIndicator } from "renderer/screens/main/components/StatusIndicator";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { CustomLaneHeaderView } from "./CustomLaneHeaderView";

const meta = {
	component: CustomLaneHeaderView,
	decorators: [
		(Story) => (
			<div className="w-64 bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		laneName: "Client work",
		isCollapsed: false,
		isDropTarget: false,
		canCreateLane: true,
		onToggleCollapse: fn(),
		onRename: fn(),
		onCreateLane: fn(),
		onMarkAllRead: fn(),
		onRemove: fn(),
	},
} satisfies Meta<typeof CustomLaneHeaderView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = {
	args: { isCollapsed: true },
};

export const CollapsedNeedsAttention: Story = {
	args: {
		isCollapsed: true,
		statusIndicator: <StatusIndicator status="permission" />,
	},
};

export const ItemDraggedOver: Story = {
	args: { isDropTarget: true },
};

export const LongName: Story = {
	args: { laneName: "Agency retainers and one-off client experiments 2026" },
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

export const MarkAllAsReadFromTheMenu: Story = {
	play: async ({ canvasElement, args }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Options for Client work",
			}),
		);
		await userEvent.click(
			await within(document.body).findByRole("menuitem", {
				name: "Mark all as read",
			}),
		);
		await expect(args.onMarkAllRead).toHaveBeenCalledTimes(1);
	},
};

export const AtSectionLimit: Story = {
	args: { canCreateLane: false },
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
