import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RestartAgentsDialog } from "./RestartAgentsDialog";

const meta = {
	component: RestartAgentsDialog,
	args: { count: 30, onCancel: fn(), onConfirm: fn() },
} satisfies Meta<typeof RestartAgentsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async () => {
	const dialog = await within(document.body).findByRole("alertdialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
};

export const ManyAgents: Story = {
	play: async ({ args }) => {
		const dialog = await openDialog();
		await expect(
			within(dialog).getByRole("heading", {
				name: "Restart 30 running agents?",
			}),
		).toBeVisible();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Restart" }),
		);
		await expect(args.onConfirm).toHaveBeenCalledTimes(1);
	},
};

export const OneAgent: Story = {
	args: { count: 1 },
	play: async ({ args }) => {
		const dialog = await openDialog();
		await expect(
			within(dialog).getByRole("heading", { name: "Restart 1 running agent?" }),
		).toBeVisible();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);
		await expect(args.onCancel).toHaveBeenCalled();
		await expect(args.onConfirm).not.toHaveBeenCalled();
	},
};
