import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PaymentMethodLabel } from "../../../BillingDetails/components/PaymentMethodLabel";
import { withSettingsShell } from "../../fixtures";
import { CreditBalance } from "./CreditBalance";

const never = () => new Promise<never>(() => {});

let failPurchase: (error: Error) => void = () => {};
const failable = () =>
	new Promise<never>((_, reject) => {
		failPurchase = reject;
	});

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
		field.blur();
		await waitFor(() => expect(field).toHaveValue(24.96));
		await expect(
			dialog.getByRole("button", { name: "Buy $24.96 of credits" }),
		).toBeEnabled();
	},
};

const typeOther = async (
	canvasElement: HTMLElement,
	text: string,
	total = "$24.96",
) => {
	const dialog = await openDialog(canvasElement, "Buy credits");
	await userEvent.click(dialog.getByRole("radio", { name: "Other" }));
	await userEvent.type(dialog.getByLabelText("Other amount"), text);
	const buy = await dialog.findByRole("button", {
		name: `Buy ${total} of credits`,
	});
	await waitFor(() => expect(buy).toBeEnabled());
	return buy;
};

/** The first click on Buy, which also blurs the Other field, buys the amount shown. */
export const BuyOtherAmountFirstClick: Story = {
	args: { post: fn(never) },
	play: async ({ args, canvasElement }) => {
		const buy = await typeOther(canvasElement, "25");
		await userEvent.click(buy);
		await waitFor(() => expect(args.post).toHaveBeenCalledTimes(1));
		await expect(args.post).toHaveBeenCalledWith("/autumn/buyGbHours", {
			organizationId: args.organizationId,
			usd: 24.96,
		});
	},
};

/** Enter in the Other field buys the amount shown, once, also with more decimals than the field's step. */
export const BuyOtherAmountEnter: Story = {
	args: { post: fn(never) },
	play: async ({ args, canvasElement }) => {
		await typeOther(canvasElement, "25.123", "$25.08");
		await userEvent.keyboard("{Enter}{Enter}");
		await waitFor(() => expect(args.post).toHaveBeenCalledTimes(1));
		await expect(args.post).toHaveBeenCalledWith("/autumn/buyGbHours", {
			organizationId: args.organizationId,
			usd: 25.08,
		});
	},
};

/** Enter does nothing while Buy is disabled: below the minimum, or before the quote answers. */
export const BuyEnterWhileDisabled: Story = {
	args: { post: fn(never) },
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(dialog.getByRole("radio", { name: "Other" }));
		await userEvent.type(dialog.getByLabelText("Other amount"), "2");
		await dialog.findByText("Enter an amount from $6 to $1,800.");
		await userEvent.keyboard("{Enter}");
		await expect(args.post).not.toHaveBeenCalled();
	},
};

export const BuyEnterBeforeQuote: Story = {
	args: { quote: fn(never), post: fn(never) },
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(dialog.getByRole("radio", { name: "Other" }));
		await userEvent.type(dialog.getByLabelText("Other amount"), "25");
		await expect(
			dialog.getByRole("button", { name: "Buy credits" }),
		).toBeDisabled();
		await userEvent.keyboard("{Enter}");
		await expect(args.post).not.toHaveBeenCalled();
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

/** The purchase has not answered yet: the dialog cannot be closed or changed. */
export const Buying: Story = {
	args: { post: fn(never) },
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(dialog.getByRole("radio", { name: "Other" }));
		const field = dialog.getByLabelText("Other amount");
		await userEvent.type(field, "60");
		field.blur();
		const buy = await dialog.findByRole("button", {
			name: "Buy $60 of credits",
		});
		await waitFor(() => expect(buy).toBeEnabled());
		await userEvent.click(buy);
		await waitFor(() =>
			expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled(),
		);
		await expect(
			dialog.getByRole("button", { name: "Buying…" }),
		).toBeDisabled();
		await expect(dialog.getByRole("radio", { name: "$30" })).toBeDisabled();
		await expect(dialog.getByRole("radio", { name: "Other" })).toBeDisabled();
		await expect(dialog.getByLabelText("Other amount")).toBeDisabled();
		await expect(
			dialog.queryByRole("button", { name: "Close" }),
		).not.toBeInTheDocument();
	},
};

/** Escape closes the buy dialog and puts focus back on the button that opened it. */
export const BuyDialogReturnsFocus: Story = {
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "Buy credits",
		});
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(dialog).not.toBeInTheDocument());
		await expect(trigger).toHaveFocus();
	},
};

/** A click outside while buying does not close the dialog, so Cancel after a failed purchase still returns focus. */
export const FailedBuyCancelReturnsFocus: Story = {
	args: { post: fn(failable) },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button", { name: "Buy credits" });
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const dialogElement = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialogElement).toBeVisible());
		const dialog = within(dialogElement);
		await userEvent.click(
			dialog.getByRole("button", { name: "Buy $60 of credits" }),
		);
		await dialog.findByRole("button", { name: "Buying…" });
		await userEvent.click(canvas.getByText("Credit balance"));
		await expect(dialog.getByRole("button", { name: "Buying…" })).toBeVisible();
		failPurchase(new Error("Card declined"));
		const cancel = dialog.getByRole("button", { name: "Cancel" });
		await waitFor(() => expect(cancel).toBeEnabled());
		await userEvent.click(cancel);
		await waitFor(() =>
			expect(within(document.body).queryByRole("dialog")).toBeNull(),
		);
		await expect(trigger).toHaveFocus();
	},
};

/** After an outside close, reopening with Other selected (its field takes focus first) and pressing Escape still returns focus. */
export const ReopenedOtherEscapeReturnsFocus: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const page = within(document.body);
		const trigger = canvas.getByRole("button", { name: "Buy credits" });
		await userEvent.click(trigger);
		const first = within(await page.findByRole("dialog"));
		await userEvent.click(first.getByRole("radio", { name: "Other" }));
		await userEvent.click(canvas.getByText("Credit balance"));
		await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const second = within(await page.findByRole("dialog"));
		await waitFor(() =>
			expect(second.getByLabelText("Other amount")).toHaveFocus(),
		);
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
		await waitFor(() => expect(trigger).toHaveFocus());
	},
};

/** Cancel in the auto top-up dialog puts focus back on the button that opened it. */
export const AutoTopupDialogReturnsFocus: Story = {
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "Auto top-up",
		});
		trigger.focus();
		await userEvent.keyboard("{Enter}");
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Cancel" }),
		);
		await waitFor(() => expect(dialog).not.toBeInTheDocument());
		await expect(trigger).toHaveFocus();
	},
};

/** Clicking Auto top-up while Buy is open closes Buy without pulling focus back, so the auto top-up dialog stays open. */
export const OutsideClickKeepsNextDialog: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const page = within(document.body);
		await userEvent.click(canvas.getByRole("button", { name: "Buy credits" }));
		await page.findByRole("dialog", { name: "Buy credits" });
		await userEvent.click(canvas.getByRole("button", { name: "Auto top-up" }));
		await waitFor(() =>
			expect(
				page.queryByRole("dialog", { name: "Buy credits" }),
			).not.toBeInTheDocument(),
		);
		const next = await page.findByRole("dialog", { name: "Auto top-up" });
		await new Promise((resolve) => setTimeout(resolve, 0));
		await waitFor(() =>
			expect(next.contains(document.activeElement)).toBe(true),
		);
		await expect(next).toBeInTheDocument();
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

/** The first click on Save, which also blurs the amount field, saves the amount shown. */
export const AutoTopupFirstClick: Story = {
	args: { post: fn(never) },
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		const amount = dialog.getByLabelText("Buy this amount");
		await userEvent.clear(amount);
		await userEvent.type(amount, "25");
		const save = dialog.getByRole("button", { name: "Save" });
		await waitFor(() => expect(save).toBeEnabled());
		await userEvent.click(save);
		await waitFor(() => expect(args.post).toHaveBeenCalledTimes(1));
		await expect(args.post).toHaveBeenCalledWith("/autumn/setAutoTopup", {
			organizationId: args.organizationId,
			enabled: true,
			thresholdUsd: 6,
			amountUsd: 24.96,
		});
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
