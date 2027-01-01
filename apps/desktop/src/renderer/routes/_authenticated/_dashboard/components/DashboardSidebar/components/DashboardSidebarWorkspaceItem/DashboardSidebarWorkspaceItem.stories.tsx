import type { Meta, StoryObj } from "@storybook/react-vite";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	CLOUD_MIGRATION,
	storyPullRequest,
	storyWorkspace,
	TAX_ROUNDING,
	WEBHOOK_RETRIES,
} from "../../fixtures";
import { prepareSidebarStory } from "../../storybook/prepareSidebarStory";
import { SidebarStoryFrame } from "../../storybook/SidebarStoryFrame";
import { DashboardSidebarWorkspaceItem } from "./DashboardSidebarWorkspaceItem";

const meta = {
	component: DashboardSidebarWorkspaceItem,
	beforeEach: prepareSidebarStory,
	decorators: [
		(Story, { args, parameters }) => (
			<SidebarStoryFrame
				activeWorkspaceId={parameters.isActive ? args.workspace.id : null}
				agentStatuses={{ [args.workspace.id]: parameters.agentStatus ?? null }}
				pinnedWorkspaces={[
					{ ...args.workspace, projectName: null, projectIconUrl: null },
				]}
			>
				<div className="w-64 bg-background py-2">
					<Story />
				</div>
			</SidebarStoryFrame>
		),
	],
	args: {
		workspace: TAX_ROUNDING,
	},
} satisfies Meta<typeof DashboardSidebarWorkspaceItem>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};

export const Active: Story = {
	parameters: { isActive: true },
};

export const AgentWorking: Story = {
	parameters: { agentStatus: "working" },
};

export const NeedsInput: Story = {
	parameters: { agentStatus: "permission" },
};

export const Unread: Story = {
	parameters: { agentStatus: "review" },
};

export const AgentFailed: Story = {
	parameters: { agentStatus: "failed" },
};

export const OpenPullRequest: Story = {
	args: { workspace: WEBHOOK_RETRIES },
};

export const DraftPullRequest: Story = {
	args: {
		workspace: {
			...WEBHOOK_RETRIES,
			pullRequest: storyPullRequest({ state: "draft" }),
		},
	},
};

export const MergedPullRequest: Story = {
	args: {
		workspace: {
			...WEBHOOK_RETRIES,
			pullRequest: storyPullRequest({ state: "merged" }),
		},
	},
};

export const Cloud: Story = {
	args: { workspace: { ...CLOUD_MIGRATION, pullRequest: null } },
};

export const CloudAsleep: Story = {
	args: {
		workspace: {
			...CLOUD_MIGRATION,
			pullRequest: null,
			sandbox: cloudRowDisplayState({
				status: "asleep",
				failureReason: null,
				agentStatus: null,
				agentStatusAt: null,
			}).sandbox,
		},
	},
};

export const RemoteHostOffline: Story = {
	args: {
		workspace: storyWorkspace({
			...TAX_ROUNDING,
			hostType: "remote-device",
			hostIsOnline: false,
		}),
	},
};

export const RemoteHostInitials: Story = {
	args: {
		workspace: storyWorkspace({
			...TAX_ROUNDING,
			hostType: "remote-device",
			hostIsOnline: false,
			hostAppearance: {
				hostName: "Studio Mac",
				icon: "prefix",
				color: "#22c55e",
			},
		}),
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("SM")).toBeVisible();
	},
};

export const Selected: Story = {
	args: { isSelected: true, onSelectionClick: () => true },
};

export const InFolder: Story = {
	args: { isInSection: true },
};

export const GroupMenu: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: within(canvasElement).getByText(TAX_ROUNDING.name),
		});
		const page = within(document.body);
		await userEvent.hover(
			await page.findByRole("menuitem", { name: "Add to group" }),
		);
		await waitFor(() =>
			expect(
				page.getByRole("menuitem", { name: "Create new group" }),
			).toBeVisible(),
		);
	},
};

export const LongName: Story = {
	args: {
		workspace: storyWorkspace({
			...TAX_ROUNDING,
			name: "Move the invoice PDF renderer to the shared document service",
		}),
	},
};

export const CreatedByATeammate: Story = {
	args: {
		workspace: storyWorkspace({
			...CLOUD_MIGRATION,
			pullRequest: null,
			isMine: false,
			creator: { userId: "user-priya", name: "Priya Raman", image: null },
		}),
	},
};

export const IconRail: Story = {
	args: { isCollapsed: true, workspace: WEBHOOK_RETRIES },
	parameters: { isActive: true },
};

export const DoubleClickStartsRename: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.dblClick(canvas.getByText("Fix tax rounding on refunds"));
		const input = await canvas.findByRole("textbox", {
			name: "Workspace name",
		});
		await userEvent.unhover(input);
		await expect(input).toHaveValue("Fix tax rounding on refunds");
		await waitFor(() => expect(input).toHaveFocus());
	},
};
