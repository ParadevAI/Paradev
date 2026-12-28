import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryQueryClientProvider } from "renderer/lib/storybook/StoryQueryClientProvider";
import { offlineHost } from "renderer/lib/storybook/storyOfflineHost";
import { expect, fn, userEvent, within } from "storybook/test";
import {
	projectId,
	pullRequest,
	root,
	status,
	workspaceId,
} from "../storybook/fixtures";
import {
	type SidebarState,
	WorkspaceSidebarFrame,
} from "../storybook/WorkspaceSidebarFrame";
import { WorkspaceRunButton } from "../WorkspaceRunButton";
import { WorkspaceSidebar } from "./WorkspaceSidebar";

const meta = {
	component: WorkspaceSidebar,
	beforeEach: () => freezeTime(new Date("2026-12-04T17:00:00Z")),
	decorators: [
		offlineHost,
		(Story) => (
			<StoryQueryClientProvider entries={[]}>
				<Story />
			</StoryQueryClientProvider>
		),
	],
	args: {
		workspaceId,
		onSelectFile: fn(),
		onSelectDiffFile: fn(),
		onOpenComment: fn(),
		onOpenPullRequest: fn(),
		onSearch: fn(),
		selectedFilePath: `${root}/src/components/CommandMenu.tsx`,
		selectedDiffTarget: {
			path: "src/search.ts",
			changeKey: "staged:src/search.ts",
		},
		runButton: (
			<WorkspaceRunButton
				projectId={projectId}
				definition={{
					source: "project-config",
					projectId,
					commands: ["bun run dev"],
				}}
				isRunning={false}
				isPending={false}
				canForceStop={false}
				onToggle={fn()}
				onForceStop={fn()}
			/>
		),
	},
} satisfies Meta<typeof WorkspaceSidebar>;
export default meta;
type Story = StoryObj<typeof meta>;

function sidebar(state: SidebarState): Story["render"] {
	return (args) => (
		<WorkspaceSidebarFrame {...state}>
			<WorkspaceSidebar {...args} />
		</WorkspaceSidebarFrame>
	);
}

export const Files: Story = { render: sidebar({ tab: "files" }) };
export const Changes: Story = { render: sidebar({ tab: "changes" }) };
export const Review: Story = { render: sidebar({ tab: "review" }) };
export const Compact: Story = {
	render: sidebar({ tab: "files", width: 240 }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", {
				name: `${i18n._(msg({ message: "Changes" }))} (7)`,
			}),
		);
		await canvas.findByRole("button", {
			name: i18n._(msg({ message: "Search changed files" })),
		});
		await userEvent.click(
			await canvas.findByRole("button", {
				name: `${i18n._(msg({ message: "Review" }))} (1)`,
			}),
		);
		await expect(
			await canvas.findByText(
				i18n._("{passingChecks}/{0} checks passing", {
					passingChecks: 1,
					0: 3,
				}),
			),
		).toBeVisible();
	},
};
export const ChangesTree: Story = {
	render: sidebar({ tab: "changes" }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", {
				name: i18n._(msg({ message: "Tree view" })),
			}),
		);
		await canvas.findByRole("button", {
			name: i18n._(msg({ message: "Folder view" })),
		});
	},
};
export const NoSearchResults: Story = {
	render: sidebar({ tab: "changes" }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", {
				name: i18n._(msg({ message: "Search changed files" })),
			}),
		);
		await userEvent.keyboard("settings");
		await expect(
			await canvas.findByText(
				i18n._(msg({ message: "No files match your search" })),
			),
		).toBeVisible();
	},
};
export const CleanWorkingTree: Story = {
	render: sidebar({
		tab: "changes",
		overrides: {
			"git.getStatus": () => ({
				...status,
				staged: [],
				unstaged: [],
				againstBase: [],
			}),
		},
	}),
};
export const NoPullRequest: Story = {
	render: sidebar({
		tab: "review",
		overrides: { "git.getPullRequest": () => null },
	}),
};

export const FilesLoading: Story = {
	render: sidebar({ tab: "files", overrides: { "workspace.get": undefined } }),
};
export const MissingWorktree: Story = {
	render: sidebar({ tab: "files", overrides: { "workspace.get": () => null } }),
};
export const ChangesLoading: Story = {
	render: sidebar({
		tab: "changes",
		overrides: { "git.getStatus": undefined },
	}),
};
export const ChangesUnavailable: Story = {
	render: sidebar({
		tab: "changes",
		overrides: {
			"git.getStatus": () => {
				throw new Error("Git status unavailable");
			},
		},
	}),
};
export const ReviewLoading: Story = {
	render: sidebar({
		tab: "review",
		overrides: { "git.getPullRequest": undefined },
	}),
};
export const ReviewUnavailable: Story = {
	render: sidebar({
		tab: "review",
		overrides: {
			"git.getPullRequest": () => {
				throw new Error("Pull request unavailable");
			},
		},
	}),
};
export const CommentsUnavailable: Story = {
	render: sidebar({
		tab: "review",
		comments: {
			reviewThreads: [],
			conversationComments: [],
			fetchFailed: true,
		},
	}),
};
export const Approved: Story = {
	render: sidebar({
		tab: "review",
		overrides: {
			"git.getPullRequest": () => ({
				...pullRequest,
				reviewDecision: "approved",
				checks: pullRequest.checks.slice(0, 1),
			}),
		},
		comments: {
			reviewThreads: [],
			conversationComments: [],
			fetchFailed: false,
		},
	}),
};
