import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { RestorePlanButton } from "./RestorePlanButton";

const meta = {
	component: RestorePlanButton,
	args: { planName: null, isRestoring: false, onRestore: fn() },
} satisfies Meta<typeof RestorePlanButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CancelScheduled: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Restore plan" }),
		);
		await expect(args.onRestore).toHaveBeenCalled();
	},
};

export const SwitchScheduled: Story = {
	args: { planName: "Ultra" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Keep Ultra" }),
		).toBeEnabled();
	},
};

export const Restoring: Story = {
	args: { planName: "Ultra", isRestoring: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Restoring..." }),
		).toBeDisabled();
	},
};
