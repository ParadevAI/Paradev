import type { Meta, StoryObj } from "@storybook/react-vite";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { offlineHost } from "renderer/lib/storybook/storyOfflineHost";
import { withPierreWorkerPool } from "renderer/lib/storybook/withPierreWorkerPool";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { WorkspaceContext } from "../../../providers/WorkspaceProvider/WorkspaceProvider";
import { NEW_DIFF_PANE } from "../../utils/openChangesPaneInStore";
import { NEW_TAB_PANE } from "../RightPaneNewTab";
import { WorkspaceSidebarFrame } from "../storybook/WorkspaceSidebarFrame";
import { cloudAnswers, paneAnswers, prRef, workspace } from "./fixtures";
import { StoryRightPane } from "./storybook/StoryRightPane";

const meta = {
	component: StoryRightPane,
	beforeEach: () => freezeTime(new Date("2026-12-04T17:00:00Z")),
	decorators: [
		(Story, context) => (
			<WorkspaceContext.Provider value={{ workspace, hostUrl: "" }}>
				<WorkspaceSidebarFrame
					width={context.parameters.paneWidth ?? 560}
					overrides={paneAnswers}
				>
					<DndProvider backend={HTML5Backend}>
						<Story />
					</DndProvider>
				</WorkspaceSidebarFrame>
			</WorkspaceContext.Provider>
		),
		offlineHost,
		(Story) => (
			<StoryCloudTrpcProvider answers={cloudAnswers}>
				<Story />
			</StoryCloudTrpcProvider>
		),
		withPierreWorkerPool,
	],
} satisfies Meta<typeof StoryRightPane>;
export default meta;
type Story = StoryObj<typeof meta>;

export const NewTab: Story = { args: { panes: [NEW_TAB_PANE] } };
export const Files: Story = {
	args: { panes: [{ kind: "files", data: { kind: "files" } }] },
};
export const OpenFileNarrow: Story = {
	args: Files.args,
	parameters: { paneWidth: 320 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const file = await waitFor(() => {
			const row = canvasElement
				.querySelector("file-tree-container")
				?.shadowRoot?.querySelector<HTMLElement>(
					'[data-item-path="package.json"]',
				);
			if (!row) throw new Error("Waiting for package.json in the file tree");
			return row;
		});
		await userEvent.click(file);
		await expect(
			await canvas.findByRole("button", { name: "Show file tree" }),
		).toBeVisible();
		await canvas.findByText(/"atlas"/);
	},
};
export const Changes: Story = {
	args: { panes: [NEW_DIFF_PANE] },
	parameters: { paneWidth: 940 },
};
export const Review: Story = {
	args: { panes: [{ kind: "review", data: { kind: "review" } }] },
	parameters: { paneWidth: 262 },
};
export const Pages: Story = {
	parameters: { paneWidth: 360 },
	args: { panes: [{ kind: "pages-list", data: { kind: "pages-list" } }] },
};
export const TerminalSessionEnded: Story = {
	args: { panes: [{ kind: "terminal", data: { terminalId: "build" } }] },
};
export const BrowserConnectionRefused: Story = {
	args: {
		panes: [{ kind: "browser", data: { url: "http://localhost:3000" } }],
	},
};
export const MobileUnavailable: Story = {
	args: { panes: [{ kind: "mobile", data: { kind: "mobile" } }] },
};
export const DesktopConnecting: Story = {
	args: { panes: [{ kind: "desktop", data: { kind: "desktop" } }] },
};
export const FilePreview: Story = {
	parameters: { paneWidth: 920 },
	args: {
		panes: [
			{
				kind: "file",
				data: { filePath: "/workspaces/atlas/src/search.ts", mode: "editor" },
			},
		],
	},
};
export const PullRequest: Story = {
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(/Search commands by name/);
	},
	args: { panes: [{ kind: "pull-request", data: prRef }] },
};
export const MultipleTabs: Story = {
	args: {
		panes: [
			NEW_TAB_PANE,
			{ kind: "files", data: { kind: "files" } },
			{ kind: "pages-list", data: { kind: "pages-list" } },
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByText("New Tab"));
		await expect(await canvas.findByText("Tools")).toBeVisible();
	},
};
export const PullRequestChanges: Story = {
	args: PullRequest.args,
	parameters: { paneWidth: 920 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: /^Changes/ }),
		);
		await canvas.findByText("search.ts");
	},
};
export const FilesChanged: Story = {
	args: { panes: [{ kind: "changes-list", data: { kind: "changes-list" } }] },
};
export const Comment: Story = {
	args: {
		panes: [
			{
				kind: "comment",
				data: {
					commentId: "101",
					authorLogin: "mira",
					body: "Can we return focus to the trigger when **Escape** closes the menu?",
					path: "src/components/CommandMenu.tsx",
					line: 42,
				},
			},
		],
	},
};
export const OpenPages: Story = {
	args: NewTab.args,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("button", { name: "Pages" }));
		await expect(
			await canvas.findByPlaceholderText("Search pages"),
		).toBeVisible();
	},
};
export const PagePreview: Story = {
	args: NewTab.args,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole("button", { name: /Keyboard shortcuts/ }),
		);
		await canvas.findByRole("heading", { name: "Keyboard shortcuts" });
	},
};
