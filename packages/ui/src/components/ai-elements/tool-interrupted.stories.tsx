import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { ToolInterrupted } from "./tool-interrupted";

const meta = {
	title: "AI Elements/ToolInterrupted",
	component: ToolInterrupted,
	args: { toolName: "Bash" },
	decorators: [
		(Story) => (
			<div className="bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof ToolInterrupted>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NameOnly: Story = {};

export const WithSubtitle: Story = {
	args: { subtitle: "bun run --cwd apps/desktop dev" },
};

export const LongSubtitle: Story = {
	args: {
		toolName: "Edit",
		subtitle:
			"apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/components/WorkspaceSidebar/WorkspaceSidebar.tsx",
	},
	decorators: [
		(Story) => (
			<div className="w-80">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const title = canvas.getByText("Edit interrupted");
		const subtitle = canvas.getByText(/WorkspaceSidebar\.tsx$/);
		await expect(title.getBoundingClientRect().height).toBe(
			subtitle.getBoundingClientRect().height,
		);
	},
};

export const LongToolName: Story = {
	args: {
		toolName: "mcp__plugin_paradev_paradev__workspaces_create_with_agent",
		subtitle: "bun run --cwd apps/desktop dev",
	},
	decorators: [
		(Story) => (
			<div className="w-48">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const title = within(canvasElement).getByText(/interrupted$/);
		const row = title.parentElement as HTMLElement;
		await expect(title.getBoundingClientRect().right).toBeLessThanOrEqual(
			row.getBoundingClientRect().right,
		);
		await expect(getComputedStyle(title).textOverflow).toBe("ellipsis");
	},
};
