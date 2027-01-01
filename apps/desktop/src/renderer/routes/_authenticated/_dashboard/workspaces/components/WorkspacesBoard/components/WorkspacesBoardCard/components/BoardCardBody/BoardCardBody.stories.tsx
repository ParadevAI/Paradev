import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { expect, fn, userEvent, within } from "storybook/test";
import { BoardCardBody } from "./BoardCardBody";

const workspace: AccessibleV2Workspace = {
	id: "workspace",
	name: "Search projects",
	branch: "lee/search-projects",
	type: "worktree",
	createdAt: new Date("2026-12-04T19:30:00Z"),
	createdByUserId: "lee",
	createdByName: "Lee Kim",
	createdByImage: null,
	isCreatedByCurrentUser: false,
	projectId: "desktop",
	projectName: "Desktop",
	projectIconUrl: null,
	hostId: "mac",
	hostName: "Mac",
	hostType: "local-device",
	hostIsOnline: true,
	isInSidebar: false,
	agentStatus: "working",
	lastAgentEventAt: null,
	pr: null,
	diffStats: null,
	sandbox: null,
	seenMarks: { terminals: [] },
	archivedAt: null,
	archiveReason: null,
};

const meta = {
	component: BoardCardBody,
	beforeEach: () => freezeTime(new Date("2026-12-04T20:00:00Z")),
	args: { workspace, showProject: true, onOpen: fn() },
	decorators: [
		(Story) => (
			<div className="w-[264px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BoardCardBody>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByText(workspace.branch)).toBeNull();
		await expect(
			canvas.getByTitle(new RegExp(`Branch: ${workspace.branch}`)),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button"));
		await expect(args.onOpen).toHaveBeenCalledOnce();
	},
};

export const BranchSaysMore: Story = {
	args: { workspace: { ...workspace, branch: "lee/search-v2" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("lee/search-v2"),
		).toBeVisible();
	},
};

export const FailedAgent: Story = {
	args: { workspace: { ...workspace, agentStatus: "failed" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: /Agent failed/ }),
		).toBeVisible();
	},
};

export const OnASingleProjectBoard: Story = {
	args: { showProject: false },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByText("Desktop")).toBeNull();
	},
};

export const CloudSession: Story = {
	args: {
		workspace: {
			...workspace,
			type: "session",
			projectId: null,
			projectName: null,
			hostType: "cloud",
			hostName: "Cloud",
			sandbox: cloudRowDisplayState({
				status: "failed",
				failureReason: null,
				agentStatus: null,
				agentStatusAt: null,
			}).sandbox,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Session")).toBeVisible();
		await expect(canvas.queryByText(workspace.branch)).toBeNull();
	},
};

export const Asleep: Story = {
	args: {
		workspace: {
			...workspace,
			hostType: "cloud",
			hostName: "Cloud",
			agentStatus: "idle",
			sandbox: cloudRowDisplayState({
				status: "asleep",
				failureReason: null,
				agentStatus: null,
				agentStatusAt: null,
			}).sandbox,
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByTitle("Cloud workspace: asleep"),
		).toBeVisible();
	},
};

export const LongTitleAndLargeDiff: Story = {
	args: {
		workspace: {
			...workspace,
			name: `workspace/${"changes".repeat(14)}`,
			agentStatus: "idle",
			pr: {
				prNumber: 11495,
				title: "Project search",
				url: "https://example.com/pull/11495",
				state: "open",
				checksStatus: "success",
				checks: [],
				reviewDecision: "approved",
				mergedAt: null,
			},
			diffStats: { additions: 123456789, deletions: 123456, fileCount: 9 },
		},
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const card = canvas.getByRole("button");
		const title = canvas.getByText(args.workspace.name);
		await expect(title.scrollWidth).toBeLessThanOrEqual(title.clientWidth);
		await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
	},
};

export const Unnamed: Story = {
	args: { workspace: { ...workspace, name: "" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(workspace.branch),
		).toBeVisible();
	},
};
