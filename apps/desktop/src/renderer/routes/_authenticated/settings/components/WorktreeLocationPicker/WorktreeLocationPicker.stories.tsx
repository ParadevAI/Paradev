import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, within } from "storybook/test";
import { WorktreeLocationPicker } from "./WorktreeLocationPicker";

const meta = {
	component: WorktreeLocationPicker,
	args: {
		currentPath: "/Users/sam/code/worktrees",
		fallbackPath: "/Users/sam/.paradev/worktrees",
		hostUrl: "http://127.0.0.1:51741",
		hostName: "this device",
		isRemoteTarget: false,
		onSelect: fn(),
		onReset: fn(),
	},
	decorators: [
		(Story, { parameters }) => (
			<div style={{ width: parameters.paneWidth ?? 640 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof WorktreeLocationPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CustomLocation: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Reset worktree location",
			}),
		).toBeEnabled();
	},
};

export const DefaultLocation: Story = {
	args: { currentPath: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("/Users/sam/.paradev/worktrees"),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Reset worktree location" }),
		).toBeNull();
	},
};

export const HostUnavailable: Story = {
	args: { currentPath: null, fallbackPath: null, hostUrl: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Host unavailable")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Change worktree location" }),
		).toBeDisabled();
	},
};

export const LongPathNarrow: Story = {
	args: {
		currentPath:
			"/Volumes/External SSD/alexandra.konstantinopoulou/projects/paradev-monorepo/.worktrees",
	},
	parameters: { paneWidth: 268 },
	play: async ({ canvasElement }) => {
		const pane = canvasElement.firstElementChild;
		if (!pane) throw new Error("Expected the story pane");
		expectInsideBox(pane);
		await expect(
			within(canvasElement).getByRole("button", {
				name: "Reset worktree location",
			}),
		).toBeVisible();
	},
};
