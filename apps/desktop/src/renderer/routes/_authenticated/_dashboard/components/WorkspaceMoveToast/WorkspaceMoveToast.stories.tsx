import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { useWorkspaceMoveProgressStore } from "../../stores/workspaceMoveProgressStore";
import { WorkspaceMoveToast } from "./WorkspaceMoveToast";

const meta = {
	component: WorkspaceMoveToast,
	args: { moveId: "ready" },
	beforeEach: ({ args: { moveId } }) => {
		const store = useWorkspaceMoveProgressStore.getState();
		store.start({
			id: moveId,
			workspaceMoveId: "move",
			name: "Checkout",
			destination: "Laptop",
			toCloud: false,
			stayed: moveId === "uncertain" ? ["Review"] : [],
			stayedTerminals: [],
			notRestartedTerminals: moveId === "uncertain" ? ["Claude"] : [],
			terminalsPending: false,
			open: fn(),
			stage: moveId === "saving" ? "saving" : "ready",
			chats: null,
			error: null,
			failedDuring: null,
			retry: null,
			cancel: null,
		});
		return () => store.remove(moveId);
	},
} satisfies Meta<typeof WorkspaceMoveToast>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Saving: Story = { args: { moveId: "saving" } };
export const Ready: Story = {};
export const UnconfirmedTerminal: Story = {
	args: { moveId: "uncertain" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Open new workspace" }),
		).toBeVisible();
		await expect(canvas.getByText(/both devices.*Claude/)).toBeVisible();
		await expect(
			canvas.getByText(/1 chat is still in the original workspace/),
		).toBeVisible();
	},
};
