import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import { DashboardSidebarProjectRow } from "./DashboardSidebarProjectRow";

const meta = {
	component: DashboardSidebarProjectRow,
	decorators: [
		(Story) => (
			<div className="w-64 bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		projectName: "Billing service",
		iconUrl: null,
		projectColor: null,
		isCollapsed: false,
		isRenaming: false,
		renameValue: "Billing service",
		onRenameValueChange: fn(),
		onSubmitRename: fn(),
		onCancelRename: fn(),
		onStartRename: fn(),
		onToggleCollapse: fn(),
		onNewWorkspace: fn(),
	},
} satisfies Meta<typeof DashboardSidebarProjectRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const CollapsedWithActiveWorkspace: Story = {
	args: { isCollapsed: true, isActive: true },
};

export const Renaming: Story = {
	args: { isRenaming: true },
	play: async ({ canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", {
			name: "Project name",
		});
		await expect(input).toHaveValue("Billing service");
		await waitFor(() => expect(input).toHaveFocus());
	},
};

export const LongName: Story = {
	args: { projectName: "Customer billing and invoicing platform service" },
};
