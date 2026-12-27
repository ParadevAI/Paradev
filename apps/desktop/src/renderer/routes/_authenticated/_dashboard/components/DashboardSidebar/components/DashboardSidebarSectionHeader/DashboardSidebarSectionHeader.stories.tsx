import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { LuPlus } from "react-icons/lu";
import { fn } from "storybook/test";
import { DashboardSidebarSectionHeader } from "./DashboardSidebarSectionHeader";

type ControlledHeaderProps = Extract<
	ComponentProps<typeof DashboardSidebarSectionHeader>,
	{ onToggle: () => void }
>;

const meta = {
	component: DashboardSidebarSectionHeader,
	decorators: [
		(Story) => (
			<div className="w-64 bg-background py-2">
				<Story />
			</div>
		),
	],
	args: {
		label: "Sessions",
		isCollapsed: false,
		onToggle: fn(),
	},
} satisfies Meta<ControlledHeaderProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Expanded: Story = {};

export const Collapsed: Story = {
	args: { isCollapsed: true },
};

export const WithAction: Story = {
	args: {
		children: (
			<button
				type="button"
				aria-label="New session"
				className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground"
			>
				<LuPlus className="size-3.5" />
			</button>
		),
	},
};

export const LongLabel: Story = {
	args: { label: "Workspaces shared by the platform infrastructure team" },
};
