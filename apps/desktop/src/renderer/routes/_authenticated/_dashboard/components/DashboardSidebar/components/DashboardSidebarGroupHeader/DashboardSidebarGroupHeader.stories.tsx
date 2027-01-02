import type { Meta, StoryObj } from "@storybook/react-vite";
import { HiMiniPlus } from "react-icons/hi2";
import { LuEllipsis } from "react-icons/lu";
import { expect, fn, userEvent, within } from "storybook/test";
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

const actionClassName =
	"flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground/80 hover:bg-fill-hover";

export const TwoActions: Story = {
	args: {
		label: (
			<span className="truncate">
				Workspaces waiting on review from the platform team
			</span>
		),
		actions: (
			<>
				<button
					type="button"
					aria-label="New workspace"
					className={actionClassName}
				>
					<HiMiniPlus className="size-4" />
				</button>
				<button
					type="button"
					aria-label="Group actions"
					data-state="open"
					className={actionClassName}
				>
					<LuEllipsis className="size-3.5" />
				</button>
			</>
		),
	},
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Group actions" }),
		).toBeVisible();
		await userEvent.click(
			canvas.getByRole("button", { name: "New workspace" }),
		);
		await expect(args.onToggleCollapse).not.toHaveBeenCalled();
	},
};
