import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { AgySubscriptionDialog } from "./AgySubscriptionDialog";

const meta = {
	component: AgySubscriptionDialog,
	args: {
		open: true,
		onOpenChange: fn(),
		onAdd: fn(async () => {}),
	},
} satisfies Meta<typeof AgySubscriptionDialog>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The name is optional and trimmed; a blank name sends null. */
export const AddsWithName: Story = {
	play: async ({ args }) => {
		await userEvent.type(await screen.findByLabelText(/Name/), "  work ");
		await userEvent.click(
			screen.getByRole("button", { name: "Add subscription" }),
		);
		await expect(args.onAdd).toHaveBeenCalledWith("work");
		await expect(args.onOpenChange).toHaveBeenCalledWith(false);
	},
};

/** A machine with no Antigravity sign-in keeps the sheet open with the reason. */
export const NotSignedIn: Story = {
	args: {
		onAdd: fn(async () => {
			throw new Error(
				"No Antigravity sign-in on this machine. Run `agy`, sign in with Google, then try again.",
			);
		}),
	},
	play: async ({ args }) => {
		await userEvent.click(
			await screen.findByRole("button", { name: "Add subscription" }),
		);
		await expect(
			await screen.findByText(/No Antigravity sign-in on this machine/),
		).toBeVisible();
		await expect(args.onOpenChange).not.toHaveBeenCalled();
	},
};
