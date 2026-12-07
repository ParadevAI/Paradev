import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PaymentMethodLabel } from "../../../BillingDetails/components/PaymentMethodLabel";
import { withSettingsShell } from "../../fixtures";
import { CreditBalance } from "./CreditBalance";

const never = () => new Promise<never>(() => {});

/** Stands in for `billing.creditQuote` with the $0.06 pack of 60 GB-minutes. */
const quote = async (usd: number) => {
	const price = Math.round(Math.floor(usd / 0.06 + 1e-9) * 6) / 100;
	return {
		purchaseUsd: price >= 6 && price <= 1800 ? price : null,
		thresholdUsd: price >= 0.06 && price <= 6000 ? price : null,
	};
};

const CREDITS_USD = {
	purchasePresetsUsd: [30, 60, 150, 300],
	purchaseMinUsd: 6,
	purchaseMaxUsd: 1800,
	autoTopupThresholdMinUsd: 0.06,
	autoTopupThresholdMaxUsd: 6000,
	autoTopupDefaultUsd: { thresholdUsd: 6, amountUsd: 60 },
	autoTopup: null,
};

const TOPUP_ON = {
	...CREDITS_USD,
	autoTopup: { enabled: true, thresholdUsd: 6, amountUsd: 60 },
};

/** The Credit balance section under the usage card on Billing settings, and the dialogs it opens. */
const meta = {
	title: "Cloud usage/Credit balance",
	component: CreditBalance,
	decorators: [
		(Story) => (
			<div className="max-w-xl">
				<Story />
			</div>
		),
		withSettingsShell,
	],
	args: {
		organizationId: "00000000-0000-4000-8000-0000000000a1",
		boughtUsd: 264.6,
		creditsUsd: CREDITS_USD,
		canBuy: true,
		isBuyOpen: false,
		onBuyOpenChange: fn(),
		paymentMethod: (
			<PaymentMethodLabel
				paymentMethod={{ type: "card", brand: "visa", last4: "4242" }}
				linkIconSrc=""
				cardBrandIconSrcs={{}}
			/>
		),
		onEditPaymentMethod: fn(),
		quote: fn(quote),
		post: fn(async () => ({})),
		refresh: fn(async () => {}),
	},
	render: function Render(args) {
		const [isBuyOpen, setIsBuyOpen] = useState(false);
		return (
			<CreditBalance
				{...args}
				isBuyOpen={isBuyOpen}
				onBuyOpenChange={setIsBuyOpen}
			/>
		);
	},
} satisfies Meta<typeof CreditBalance>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async (canvasElement: HTMLElement, trigger: string) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: trigger }),
	);
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
};

export const NothingBought: Story = {
	args: { boughtUsd: 0 },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("$0.00")).toBeVisible();
	},
};

export const AutoTopupOn: Story = {
	args: { creditsUsd: TOPUP_ON },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/falls below \$6, add \$60\.$/),
		).toBeVisible();
	},
};

/** An admin who is not an owner sees the balance and the check line, no buttons. */
export const Admin: Story = {
	args: { creditsUsd: TOPUP_ON, canBuy: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("$264.60")).toBeVisible();
		await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
	},
};

export const BuyDialog: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await expect(dialog.getByText("$264.60")).toBeVisible();
		await expect(
			dialog.getByRole("button", { name: "Buy $60 of credits" }),
		).toBeEnabled();
	},
};

/** Buys the $60 preset in dollars. */
export const BuySendsDollars: Story = {
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(
			dialog.getByRole("button", { name: "Buy $60 of credits" }),
		);
		await waitFor(() =>
			expect(args.post).toHaveBeenCalledWith("/autumn/buyGbHours", {
				organizationId: args.organizationId,
				usd: 60,
			}),
		);
	},
};

/** An Other amount snaps on blur to what the server quotes: $25 buys $24.96. */
export const BuyOtherAmount: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(dialog.getByRole("radio", { name: "Other" }));
		const field = dialog.getByLabelText("Other amount");
		await userEvent.type(field, "25");
		await userEvent.tab();
		await waitFor(() => expect(field).toHaveValue(24.96));
		await expect(
			dialog.getByRole("button", { name: "Buy $24.96 of credits" }),
		).toBeEnabled();
	},
};

export const BuyOutOfRange: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(dialog.getByRole("radio", { name: "Other" }));
		await userEvent.type(dialog.getByLabelText("Other amount"), "2");
		await expect(
			await dialog.findByText("Enter an amount from $6 to $1,800."),
		).toBeVisible();
		await expect(
			dialog.getByRole("button", { name: "Buy credits" }),
		).toBeDisabled();
	},
};

/** The purchase has not answered yet: the dialog cannot be closed. */
export const Buying: Story = {
	args: { post: fn(never) },
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(
			dialog.getByRole("button", { name: "Buy $60 of credits" }),
		);
		await waitFor(() =>
			expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled(),
		);
	},
};

/** Off: the server's defaults, Save, no Turn off. */
export const AutoTopupDialogOff: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await expect(dialog.getByLabelText(/falls below$/)).toHaveValue(6);
		await expect(dialog.getByLabelText("Buy this amount")).toHaveValue(60);
		await expect(
			dialog.queryByRole("button", { name: "Turn off" }),
		).not.toBeInTheDocument();
	},
};

export const AutoTopupSendsDollars: Story = {
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		const save = dialog.getByRole("button", { name: "Save" });
		await waitFor(() => expect(save).toBeEnabled());
		await userEvent.click(save);
		await waitFor(() =>
			expect(args.post).toHaveBeenCalledWith("/autumn/setAutoTopup", {
				organizationId: args.organizationId,
				enabled: true,
				thresholdUsd: 6,
				amountUsd: 60,
			}),
		);
	},
};

export const AutoTopupDialogOn: Story = {
	args: { creditsUsd: TOPUP_ON },
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await expect(dialog.getByRole("button", { name: "Update" })).toBeVisible();
		await expect(
			dialog.getByRole("button", { name: "Turn off" }),
		).toBeVisible();
	},
};

/** Turn off sends only `enabled: false`. */
export const TurnOff: Story = {
	args: { creditsUsd: TOPUP_ON },
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await userEvent.click(dialog.getByRole("button", { name: "Turn off" }));
		await waitFor(() =>
			expect(args.post).toHaveBeenCalledWith("/autumn/setAutoTopup", {
				organizationId: args.organizationId,
				enabled: false,
			}),
		);
	},
};

export const AutoTopupOutOfRange: Story = {
	args: { creditsUsd: TOPUP_ON },
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		const amount = dialog.getByLabelText("Buy this amount");
		await userEvent.clear(amount);
		await userEvent.type(amount, "2");
		await expect(
			await dialog.findByText("Enter an amount from $6 to $1,800."),
		).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Update" })).toBeDisabled();
	},
};
