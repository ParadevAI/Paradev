import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { withSettingsShell } from "../../fixtures";
import { GbHourPurchase } from "./GbHourPurchase";

const never = () => new Promise<never>(() => {});
const hours = (gbHours: number) => gbHours * 60;

/** The two rows under the allowance card on Billing settings, and the dialogs they open. */
const meta = {
	title: "Cloud usage/GB-hour purchase",
	component: GbHourPurchase,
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
		boughtRemainingUsd: null,
		creditsUsd: { allowanceAndCreditsRemainingUsd: 224.83, autoTopup: null },
		post: fn(async () => ({})),
		refresh: fn(async () => {}),
	},
} satisfies Meta<typeof GbHourPurchase>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async (canvasElement: HTMLElement, trigger: string) => {
	await userEvent.click(
		within(canvasElement).getByRole(
			trigger === "Auto top-up" ? "switch" : "button",
			{ name: trigger },
		),
	);
	const dialog = await within(document.body).findByRole("dialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
};

export const AutoTopupOff: Story = {};

export const AutoTopupOn: Story = {
	args: {
		autoTopup: {
			enabled: true,
			thresholdGbMinutes: hours(250),
			quantityGbMinutes: hours(2500),
		},
		boughtRemainingUsd: 30,
		creditsUsd: {
			allowanceAndCreditsRemainingUsd: 254.83,
			autoTopup: { thresholdUsd: 15, amountUsd: 150 },
		},
	},
};

/** In overage the whole balance is below zero and shows so. */
export const InOverage: Story = {
	args: {
		...AutoTopupOn.args,
		creditsUsd: {
			allowanceAndCreditsRemainingUsd: -6,
			autoTopup: { thresholdUsd: 15, amountUsd: 150 },
		},
	},
};

/** Turning off sends only `enabled: false`, so a stored setting outside today's range still saves. */
export const TurnOff: Story = {
	args: AutoTopupOn.args,
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("switch", { name: "Auto top-up" }),
		);
		await expect(args.post).toHaveBeenCalledWith("/autumn/setAutoTopup", {
			organizationId: args.organizationId,
			enabled: false,
		});
	},
};

/** The buy dialog on its default amount. */
export const BuyDialog: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy GB-hours");
		await expect(
			dialog.getByRole("button", { name: "Buy for $60" }),
		).toBeEnabled();
	},
};

/** A custom amount is sold in whole packs: 750 GB-hours is eight packs of 100. */
export const CustomAmount: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Buy GB-hours");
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
		const dialog = await openDialog(canvasElement, "Buy GB-hours");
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
		const dialog = await openDialog(canvasElement, "Buy GB-hours");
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

/** Turning the switch on asks for the threshold and the amount first. */
export const AutoTopupDialog: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Auto top-up");
		await expect(dialog.getByText("Top-up amount")).toBeVisible();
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
		creditsUsd: {
			allowanceAndCreditsRemainingUsd: 224.83,
			autoTopup: { thresholdUsd: 4.5, amountUsd: 90 },
		},
	},
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Edit");
		await expect(
			dialog.getByRole("combobox", { name: "Threshold" }),
		).toHaveTextContent("75 GB-hours");
		await expect(
			dialog.getByRole("combobox", { name: "Top-up amount" }),
		).toHaveTextContent("$90 (1,500 GB-hours)");
	},
};
