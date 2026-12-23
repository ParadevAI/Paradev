import type { Meta, StoryObj } from "@storybook/react-vite";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	BILLING_PROJECT,
	CLOUD_MIGRATION,
	PINNED_WORKSPACE,
} from "../../fixtures";
import { prepareSidebarStory } from "../../storybook/prepareSidebarStory";
import { SidebarStoryFrame } from "../../storybook/SidebarStoryFrame";
import { DashboardSidebarPinnedSection } from "./DashboardSidebarPinnedSection";

const PINNED_PAGES = [
	{ id: "page-runbook", slug: "billing-runbook", title: "Billing runbook" },
	{
		id: "page-launch",
		slug: "q1-launch-checklist",
		title: "Q1 launch checklist",
	},
];

const meta = {
	component: DashboardSidebarPinnedSection,
	beforeEach: prepareSidebarStory,
	decorators: [
		(Story, { args }) => (
			<SidebarStoryFrame
				projects={[BILLING_PROJECT]}
				pinnedWorkspaces={args.pinnedWorkspaces}
				isSidebarCollapsed={args.isCollapsed}
			>
				<div
					className={
						args.isCollapsed
							? "w-13 bg-background py-2"
							: "w-64 bg-background py-2"
					}
				>
					<Story />
				</div>
			</SidebarStoryFrame>
		),
	],
	args: {
		pinnedWorkspaces: [
			PINNED_WORKSPACE,
			{
				...CLOUD_MIGRATION,
				isPinned: true,
				projectName: BILLING_PROJECT.name,
				projectIconUrl: null,
			},
		],
		pinnedPages: [],
		showsPinnedPages: true,
		showsDropZone: false,
		onUnpinPage: fn(),
		onWorkspaceHover: fn(),
	},
} satisfies Meta<typeof DashboardSidebarPinnedSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Workspaces: Story = {};

export const WorkspacesAndPages: Story = {
	args: { pinnedPages: PINNED_PAGES },
};

export const PagesOnly: Story = {
	args: { pinnedWorkspaces: [], pinnedPages: PINNED_PAGES },
};

export const Collapsed: Story = {
	beforeEach: () => {
		useSidebarSectionsCollapseStore.getState().toggle("pinned");
	},
};

export const DropTargetForTheFirstPin: Story = {
	args: { pinnedWorkspaces: [], showsDropZone: true },
};

export const IconRail: Story = {
	args: { isCollapsed: true, pinnedPages: PINNED_PAGES },
};

export const UnpinAPageFromItsMenu: Story = {
	args: { pinnedPages: PINNED_PAGES },
	play: async ({ canvasElement, args }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByText("Billing runbook"),
		});
		const item = await within(document.body).findByRole("menuitem");
		await waitFor(() => expect(item).toBeVisible());
		await userEvent.click(item);
		await expect(args.onUnpinPage).toHaveBeenCalledWith("page-runbook");
	},
};
