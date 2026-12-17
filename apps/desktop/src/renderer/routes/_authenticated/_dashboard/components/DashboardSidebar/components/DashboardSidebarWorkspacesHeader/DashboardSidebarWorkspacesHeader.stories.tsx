import type { Meta, StoryObj } from "@storybook/react-vite";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { prepareSidebarStory } from "../../storybook/prepareSidebarStory";
import { SidebarStoryFrame } from "../../storybook/SidebarStoryFrame";
import { DashboardSidebarWorkspacesHeader } from "./DashboardSidebarWorkspacesHeader";

const meta = {
	component: DashboardSidebarWorkspacesHeader,
	beforeEach: prepareSidebarStory,
	decorators: [
		(Story) => (
			<SidebarStoryFrame>
				<div className="w-64 bg-background py-2">
					<Story />
				</div>
			</SidebarStoryFrame>
		),
	],
	args: {
		sortMode: "manual",
		onSortModeChange: fn(),
		hostFilter: "all",
		onHostFilterChange: fn(),
		filterQuery: "",
		onFilterQueryChange: fn(),
	},
} satisfies Meta<typeof DashboardSidebarWorkspacesHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Collapsed: Story = {
	beforeEach: () => {
		useSidebarSectionsCollapseStore.getState().toggle("workspaces");
	},
};

export const FilterWithQuery: Story = {
	args: { filterQuery: "billing" },
};

export const SortedByLastActive: Story = {
	args: { sortMode: "active" },
};

export const CloudWorkspacesOnly: Story = {
	args: { hostFilter: "cloud" },
};

export const OpeningTheFilterDoesNotCollapseTheLane: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Filter projects" }),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("textbox", { name: "Filter projects" }),
			).toHaveFocus(),
		);
		await expect(
			useSidebarSectionsCollapseStore.getState().collapsed.workspaces,
		).toBe(false);
	},
};

export const AddProjectMenuOpen: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Add project" }),
		);
		await waitFor(() =>
			expect(
				within(document.body).getByRole("menuitem", { name: "Clone from URL" }),
			).toBeVisible(),
		);
		await expect(
			useSidebarSectionsCollapseStore.getState().collapsed.workspaces,
		).toBe(false);
	},
};
