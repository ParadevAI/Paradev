import type { Meta, StoryObj } from "@storybook/react-vite";
import { useSidebarSectionsCollapseStore } from "renderer/stores/sidebar-sections-collapse";
import { fn } from "storybook/test";
import {
	SESSION_CHILDREN,
	SESSION_CHILDREN_WITH_FOLDER,
	SESSIONS,
} from "../../fixtures";
import { prepareSidebarStory } from "../../storybook/prepareSidebarStory";
import { SidebarStoryFrame } from "../../storybook/SidebarStoryFrame";
import { DashboardSidebarSessionsSection } from "./DashboardSidebarSessionsSection";

const meta = {
	component: DashboardSidebarSessionsSection,
	beforeEach: prepareSidebarStory,
	decorators: [
		(Story, { args, parameters }) => (
			<SidebarStoryFrame
				sessionChildren={parameters.sessionChildren ?? SESSION_CHILDREN}
				activeWorkspaceId={parameters.activeWorkspaceId ?? null}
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
		sessionWorkspaces: SESSIONS,
		onWorkspaceHover: fn(),
		onDeleteSection: fn(),
		onRenameSection: fn(),
		onToggleSectionCollapse: fn(),
	},
} satisfies Meta<typeof DashboardSidebarSessionsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sessions: Story = {};

export const ActiveSession: Story = {
	parameters: { activeWorkspaceId: SESSIONS[0].id },
};

export const WithFolder: Story = {
	parameters: { sessionChildren: SESSION_CHILDREN_WITH_FOLDER },
};

export const NoSessions: Story = {
	args: { sessionWorkspaces: [] },
	parameters: { sessionChildren: [] },
};

export const Collapsed: Story = {
	beforeEach: () => {
		useSidebarSectionsCollapseStore.getState().toggle("sessions");
	},
};

export const IconRail: Story = {
	args: { isCollapsed: true },
};
