import type { Meta, StoryObj } from "@storybook/react-vite";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import { expect, within } from "storybook/test";
import {
	failedSandboxSession,
	manyWorkingWorkspaces,
	NOW,
	needsPermissionWorkspace,
} from "../../fixtures";
import { boardStoryFrame } from "../../storybook/boardStoryFrame";
import { WorkspacesBoardColumn } from "./WorkspacesBoardColumn";

const meta = {
	component: WorkspacesBoardColumn,
	args: {
		column: "attention",
		workspaces: [needsPermissionWorkspace, failedSandboxSession],
		showProject: true,
	},
	beforeEach: () => freezeTime(NOW),
	decorators: [
		(Story) => (
			<div className="flex h-[480px]" data-testid="board">
				<Story />
			</div>
		),
		boardStoryFrame,
	],
} satisfies Meta<typeof WorkspacesBoardColumn>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithCards: Story = {
	play: async ({ canvasElement }) => {
		const lane = within(canvasElement).getByRole("list", {
			name: "Needs attention",
		});
		await expect(within(lane).getAllByRole("listitem")).toHaveLength(2);
		await expect(
			within(lane).getByRole("button", { name: /Sandbox stopped responding/ }),
		).toBeVisible();
		await expect(
			within(lane).queryByRole("button", { name: /Needs input/ }),
		).toBeNull();
	},
};

export const Empty: Story = {
	args: { column: "review", workspaces: [] },
};

export const EmptyWithoutRoom: Story = {
	args: { column: "finished", workspaces: [] },
	decorators: [
		(Story) => (
			<div className="flex w-11">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const lane = canvas.getByTitle("Finished · unread");
		const count = canvas.getByText("0").getBoundingClientRect();
		await expect(count.right).toBeLessThanOrEqual(
			lane.getBoundingClientRect().right,
		);
	},
};

export const Overflowing: Story = {
	args: { column: "working", workspaces: manyWorkingWorkspaces },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const board = canvas.getByTestId("board").getBoundingClientRect();
		const lastCard = canvas.getAllByRole("button").at(-1);
		lastCard?.scrollIntoView();
		await expect(lastCard?.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			board.bottom,
		);
		await expect(
			canvas.getByText("Working").getBoundingClientRect().top,
		).toBeGreaterThanOrEqual(board.top);
	},
};
