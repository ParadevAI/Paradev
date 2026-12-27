import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { DashboardSidebarGroupHeader } from "./DashboardSidebarGroupHeader";

const meta = {
	component: DashboardSidebarGroupHeader,
	decorators: [
		(Story) => (
			<div className="w-64 bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		label: <span className="truncate">Billing migration</span>,
		isCollapsed: false,
		onToggleCollapse: fn(),
	},
} satisfies Meta<typeof DashboardSidebarGroupHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = {
	args: { isCollapsed: true },
};

export const CollapsedWithActiveWorkspace: Story = {
	args: { isCollapsed: true, isActive: true },
};

export const TopLevel: Story = {
	args: { indentation: "top-level" },
};

export const LongLabel: Story = {
	args: {
		label: (
			<span className="truncate">
				Workspaces waiting on review from the platform team
			</span>
		),
	},
};
