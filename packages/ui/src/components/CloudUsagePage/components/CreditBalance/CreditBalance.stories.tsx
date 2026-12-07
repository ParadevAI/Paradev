import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { withSettingsShell } from "../../fixtures";
import { CreditBalance } from "./CreditBalance";

const never = () => new Promise<never>(() => {});
const hours = (gbHours: number) => gbHours * 60;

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
		pack: { gbMinutes: hours(100), price: 6 },
		autoTopup: null,
		boughtUsd: 0,
		creditsUsd: { autoTopup: null },
		canBuy: true,
		isBuyOpen: false,
		onBuyOpenChange: fn(),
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

export const AutoTopupOff: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("$0.00")).toBeVisible();
	},
};

export const AutoTopupOn: Story = {
	args: {
		autoTopup: {
			enabled: true,
			thresholdGbMinutes: hours(250),
			quantityGbMinutes: hours(2500),
		},
		boughtUsd: 30,
		creditsUsd: { autoTopup: { thresholdUsd: 15, amountUsd: 150 } },
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("$30.00")).toBeVisible();
	},
};

/** An admin who is not an owner sees the balance and the check line, no buttons. */
export const Admin: Story = {
	args: { ...AutoTopupOn.args, canBuy: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/falls below \$15, add \$150\.$/),
		).toBeVisible();
		await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
	},
};

/** Turning off sends only `enabled: false`, so a stored setting outside today's range still saves. */
export const TurnOff: Story = {
	args: AutoTopupOn.args,
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await userEvent.click(dialog.getByRole("button", { name: "Turn off" }));
		await expect(args.post).toHaveBeenCalledWith("/autumn/setAutoTopup", {
			organizationId: args.organizationId,
			enabled: false,
		});
	},
};

/** The buy dialog on its default amount. */
export const BuyDialog: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await expect(
			dialog.getByRole("button", { name: "Buy for $60" }),
		).toBeEnabled();
	},
};

/** A custom amount is sold in whole packs: 750 GB-hours is eight packs of 100. */
export const CustomAmount: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.type(
			dialog.getByRole("spinbutton", { name: "Custom amount of GB-hours" }),
			"750",
		);
		await expect(
			await dialog.findByRole("button", { name: "Buy for $48" }),
		).toBeEnabled();
	},
};

export const CustomAmountOutOfRange: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.type(
			dialog.getByRole("spinbutton", { name: "Custom amount of GB-hours" }),
			"40",
		);
		await expect(
			await dialog.findByText(
				"Enter a whole number from 100 to 30,000 GB-hours.",
			),
		).toBeVisible();
		await expect(dialog.getByRole("button", { name: "Buy" })).toBeDisabled();
	},
};

/** The purchase has not answered yet: the dialog cannot be closed. */
export const Buying: Story = {
	args: { post: fn(never) },
	play: async ({ args, canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy credits");
		await userEvent.click(dialog.getByRole("button", { name: "Buy for $60" }));
		await waitFor(() =>
			expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled(),
		);
		await expect(args.post).toHaveBeenCalledWith("/autumn/buyGbHours", {
			organizationId: args.organizationId,
			gbHours: 1000,
		});
	},
};

/** Auto top-up asks for the threshold and the amount; Turn off shows only when it is on. */
export const AutoTopupDialog: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await expect(dialog.getByText("Top-up amount")).toBeVisible();
		await expect(
			dialog.queryByRole("button", { name: "Turn off" }),
		).not.toBeInTheDocument();
	},
};

/** Settings saved from elsewhere that are not among the presets stay selectable. */
export const EditCustomTopup: Story = {
	args: {
		autoTopup: {
			enabled: true,
			thresholdGbMinutes: hours(75),
			quantityGbMinutes: hours(1500),
		},
		creditsUsd: { autoTopup: { thresholdUsd: 4.5, amountUsd: 90 } },
	},
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await expect(
			dialog.getByRole("combobox", { name: "Threshold" }),
		).toHaveTextContent("75 GB-hours");
		await expect(
			dialog.getByRole("combobox", { name: "Top-up amount" }),
		).toHaveTextContent("$90 (1,500 GB-hours)");
	},
};
