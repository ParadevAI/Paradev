import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { SharedComponentList } from "./SharedComponentList";

const meta = {
	title: "Design/Shared component list",
	component: SharedComponentList,
	args: {
		items: [
			{
				name: "MarkdownRenderer",
				path: "renderer/components/MarkdownRenderer",
				sites: 12,
				note: "Canonical markdown surface for agent output, comments, and docs",
			},
			{
				name: "AgentSelect",
				path: "renderer/components/AgentSelect",
				sites: 7,
				note: "Agent picker used by every session-creation flow",
			},
			{
				name: "ColorSelector",
				path: "renderer/components/ColorSelector",
				sites: 3,
				note: "Workspace accent-color picker",
			},
			{
				name: "OpenInButton",
				path: "renderer/components/OpenInButton",
				note: "Split button: open worktree in default app + app-picker dropdown",
			},
		],
	},
	decorators: [
		(Story) => (
			<div className="max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SharedComponentList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("12×")).toBeVisible();
		await expect(canvas.getByText("OpenInButton")).toBeVisible();
	},
};

export const WithoutImportCounts: Story = {
	args: {
		items: [
			{
				name: "Workspace",
				path: "packages/panes/src/react/components/Workspace",
				note: "Pane-layout root: renders a workspace's pane tree",
			},
			{
				name: "PaneHeaderActions",
				path: "packages/panes/src/react/components/PaneHeaderActions",
				note: "Standard action strip for pane headers",
			},
		],
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("PaneHeaderActions")).toBeVisible();
		await expect(canvas.queryByText(/×$/)).toBeNull();
	},
};
