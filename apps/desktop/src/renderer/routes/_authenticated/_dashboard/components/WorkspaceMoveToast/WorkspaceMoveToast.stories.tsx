import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { useWorkspaceMoveProgressStore } from "../../stores/workspaceMoveProgressStore";
import { WorkspaceMoveToast } from "./WorkspaceMoveToast";

const meta = {
	component: WorkspaceMoveToast,
	args: { moveId: "ready" },
	beforeEach: ({ args: { moveId } }) => {
		const busy = moveId === "busy";
		const store = useWorkspaceMoveProgressStore.getState();
		store.start({
			id: moveId,
			workspaceMoveId: "move",
			name: "Checkout",
			destination: "Laptop",
			toCloud: false,
			stayed:
				moveId === "uncertain"
					? [
							{
								chatSessionId: "review",
								title: "Review",
								reason: "unsupported_agent",
							},
						]
					: moveId === "skipped"
						? [
								{
									chatSessionId: "a",
									title: "Review checkout",
									reason: "unsupported_agent",
								},
								{
									chatSessionId: "b",
									title: "Fix flaky test",
									reason: "The chat changed after it was packed",
								},
								{
									chatSessionId: "c",
									title: "Update README",
									reason: "failed",
								},
							]
						: [],
			stayedTerminals: [],
			notRestartedTerminals: moveId === "uncertain" ? ["Claude"] : [],
			terminalsPending: false,
			open: moveId === "skipped" ? null : fn(),
			openOriginal: moveId === "skipped" ? fn() : undefined,
			stage: busy
				? "failed"
				: moveId === "partial"
					? "partial"
					: moveId === "saving"
						? "saving"
						: "ready",
			chats: moveId === "partial" ? { total: 4, ready: 3, failed: 1 } : null,
			error: busy ? "An agent is still working." : null,
			failedDuring: busy ? "saving" : null,
			retry: busy ? fn() : null,
			stopAndMove: busy ? fn() : undefined,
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
		await expect(canvas.getByText("Review")).not.toBeVisible();
	},
};

export const SkippedChats: Story = {
	tags: ["screenshot"],
	args: { moveId: "skipped" },
	play: async ({ canvasElement, userEvent }) => {
		const canvas = within(canvasElement);
		const details = canvas.getByText("Details");
		await expect(
			canvas.getByText(/3 chats are still in the original workspace/),
		).toBeVisible();
		await expect(canvas.getByText("Review checkout")).not.toBeVisible();
		await userEvent.click(details);
		await expect(canvas.getByText("Review checkout")).toBeVisible();
		await expect(
			canvas.getByText("This agent doesn’t support chat transfers."),
		).toBeVisible();
		await expect(
			canvas.getByText("This chat changed during the move."),
		).toBeVisible();
		await expect(
			canvas.getByText("Couldn’t prepare this chat for transfer."),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Try again" }),
		).toBeNull();
		await userEvent.click(details);
		await expect(canvas.getByText("Review checkout")).not.toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Open the original workspace" }),
		).toBeVisible();
	},
};
export const FailedChat: Story = {
	args: { moveId: "partial" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("1 chat could not move. Open it to try again."),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Open new workspace" }),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Try again" }),
		).toBeNull();
	},
};

export const Busy: Story = {
	args: { moveId: "busy" },
	play: async ({ canvasElement, userEvent }) => {
		const canvas = within(canvasElement);
		const move = useWorkspaceMoveProgressStore.getState().moves.busy;
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(move?.retry).toHaveBeenCalledOnce();
		await expect(move?.stopAndMove).not.toHaveBeenCalled();
		await userEvent.click(
			canvas.getByRole("button", { name: "Stop and move" }),
		);
		await expect(move?.stopAndMove).toHaveBeenCalledOnce();
	},
};
