import type { Meta, StoryObj } from "@storybook/react-vite";
import { LuArchive } from "react-icons/lu";
import { cloudRowDisplayState } from "renderer/routes/_authenticated/_dashboard/utils/cloudRowDisplayState";
import { expect, fn, userEvent, within } from "storybook/test";
import { ArchivedWorkspaceRowView } from "../ArchivedWorkspacesList/components/ArchivedWorkspaceRow/components/ArchivedWorkspaceRowView";
import { WorkspaceDiffStats } from "../WorkspaceDiffStats";
import { workspace } from "./fixtures";
import { WorkspaceRowLayout } from "./WorkspaceRowLayout";

const meta = {
	component: WorkspaceRowLayout,
	args: {
		workspace,
		timeTitle: "Last agent activity 3 hours ago",
		timeLabel: "3h",
		onActivate: fn(),
	},
	decorators: [
		(Story) => (
			<div className="@container w-full max-w-[940px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof WorkspaceRowLayout>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ActiveAndArchived: Story = {
	render: (args) => (
		<>
			<WorkspaceRowLayout {...args} status={<span className="size-4" />} />
			<ArchivedWorkspaceRowView
				workspace={{ ...workspace, hostType: "cloud" }}
				timeLabel="2h"
				archivedAtLabel="Archived 2 hours ago"
				restore={{ onRestore: fn() }}
				onRowClick={fn()}
			/>
		</>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const [active, archive] = canvas.getAllByRole("button", {
			name: /sidebar-quota-rings/,
		});
		await expect(active.getBoundingClientRect().height).toBe(
			archive.getBoundingClientRect().height,
		);
		for (const row of [active, archive]) {
			await expect(row.title).toContain(workspace.branch);
		}
		const [first, second] = canvas.getAllByText(workspace.name);
		await expect(first.getBoundingClientRect().x).toBe(
			second.getBoundingClientRect().x,
		);
	},
};

export const Asleep: Story = {
	args: {
		workspace: {
			...workspace,
			hostType: "cloud",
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

export const KeyboardActions: Story = {
	args: {
		hoverActions: (
			<button type="button" className="size-5" aria-label="Archive workspace">
				<LuArchive className="size-3.5" />
			</button>
		),
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.tab();
		await userEvent.keyboard("{Enter}");
		await expect(args.onActivate).toHaveBeenCalledOnce();
		await userEvent.tab();
		await expect(
			canvas.getByRole("button", { name: "Archive workspace" }),
		).toHaveFocus();
		await userEvent.keyboard(" ");
		await expect(args.onActivate).toHaveBeenCalledOnce();
	},
};

export const LargeDiff: Story = {
	args: {
		children: (
			<WorkspaceDiffStats
				workspace={{
					diffStats: { additions: 181909, deletions: 25, fileCount: 13 },
				}}
				className="flex gap-1.5 text-xs"
			/>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("+181.9k")).toBeVisible();
		await expect(canvas.getByTitle("13 changed files")).toHaveTextContent(
			"−25",
		);
	},
};

export const Session: Story = {
	args: {
		workspace: {
			...workspace,
			type: "session",
			branch: "main",
			projectName: null,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByTitle(workspace.name)).toHaveTextContent(
			workspace.name,
		);
		await expect(canvas.getByRole("button").title).not.toContain("main");
	},
};
