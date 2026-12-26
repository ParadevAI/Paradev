import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { useWorkspacesFilterStore as store } from "../../stores/workspacesFilterStore";
import { WorkspacesEmptyState } from "./WorkspacesEmptyState";

const meta = {
	component: WorkspacesEmptyState,
	beforeEach: () => {
		const reset = () => store.setState(store.getInitialState());
		reset();
		return reset;
	},
} satisfies Meta<typeof WorkspacesEmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NoWorkspaces: Story = {};
export const NoResults: Story = {
	beforeEach: () => {
		store.getState().applyView("working");
		store.setState({ searchQuery: "unmatched", viewMode: "board" });
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Clear filters" }),
		);
		await expect(canvas.getByText("No workspaces yet")).toBeVisible();
	},
};
