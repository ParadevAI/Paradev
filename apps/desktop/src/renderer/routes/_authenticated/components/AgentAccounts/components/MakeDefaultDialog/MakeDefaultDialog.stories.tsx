import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectInsideBox } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { MakeDefaultDialog } from "./MakeDefaultDialog";

const meta = {
	component: MakeDefaultDialog,
	args: {
		prompt: {
			providerLabel: "Claude Code",
			accountLabel: "maya@northwind.dev",
			runningCount: 0,
		},
		onCancel: fn(),
		onConfirm: fn(),
	},
} satisfies Meta<typeof MakeDefaultDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async () => {
	const dialog = await within(document.body).findByRole("alertdialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
};

export const NoRunningAgents: Story = {
	play: async ({ args }) => {
		const dialog = await openDialog();
		await expect(within(dialog).queryByRole("checkbox")).toBeNull();
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Make default" }),
		);
		await expect(args.onConfirm).toHaveBeenCalledWith(false);
	},
};

export const RestartRunningAgents: Story = {
	args: {
		prompt: {
			providerLabel: "Codex",
			accountLabel: "jonas@northwind.dev",
			runningCount: 3,
		},
	},
	play: async ({ args }) => {
		const dialog = await openDialog();
		await userEvent.click(
			within(dialog).getByRole("checkbox", {
				name: "Restart 3 running agents on it now. Each session picks its conversation back up.",
			}),
		);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Make default" }),
		);
		await expect(args.onConfirm).toHaveBeenCalledWith(true);
	},
};

export const LongAccountLabel: Story = {
	args: {
		prompt: {
			providerLabel: "Claude Code",
			accountLabel:
				"alexandria.konstantinopoulou-vanderberg@engineering.northwind-holdings.example.com",
			runningCount: 1,
		},
	},
	play: async () => {
		const dialog = await openDialog();
		const confirm = within(dialog).getByRole("button", {
			name: "Make default",
		});
		await expect(confirm.scrollWidth).toBeLessThanOrEqual(confirm.clientWidth);
		expectInsideBox(dialog);
	},
};
