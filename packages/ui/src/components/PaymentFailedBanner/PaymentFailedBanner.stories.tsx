import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { PaymentFailedBanner } from "./PaymentFailedBanner";

const meta = {
	title: "Billing/Payment failed banner",
	component: PaymentFailedBanner,
	decorators: [withSettingsShell],
	args: {
		isOwner: true,
		isOpeningPortal: false,
		onUpdatePaymentMethod: fn(),
	},
} satisfies Meta<typeof PaymentFailedBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Owner: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Update payment method",
			}),
		);
		await expect(args.onUpdatePaymentMethod).toHaveBeenCalledOnce();
	},
};

export const NotOwner: Story = {
	args: { isOwner: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button"),
		).not.toBeInTheDocument();
	},
};

/** The billing portal is opening: the button is disabled until it does. */
export const OpeningPortal: Story = {
	args: { isOpeningPortal: true },
};
