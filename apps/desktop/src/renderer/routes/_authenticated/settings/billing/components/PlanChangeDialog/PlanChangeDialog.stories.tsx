import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { PendingPlanChange } from "../../hooks/useBillingActions";
import { PlanChangeDialog } from "./PlanChangeDialog";

const UPGRADE: PendingPlanChange = {
	options: {
		planId: "ultra_monthly",
		planName: "Ultra",
		annual: false,
		seats: 4,
		source: "billing_plans",
	},
	preview: {
		total: 517.33,
		currency: "USD",
		lineItems: [
			{
				displayName: "Ultra seats",
				description: "4 seats from Nov 18 to Dec 18",
				total: 693.33,
			},
			{
				displayName: "Team seats",
				description: "Unused time on 4 seats",
				total: -176,
			},
		],
		nextCycle: { startsAt: Date.parse("2026-12-18T08:00:00.000Z"), total: 800 },
		incoming: [{ planId: "ultra_monthly", effectiveAt: null }],
		redirectToCheckout: false,
	},
};

const dialog = () => within(document.body).findByRole("dialog");

const meta = {
	component: PlanChangeDialog,
	args: {
		change: UPGRADE,
		isConfirming: false,
		onConfirm: fn(),
		onDismiss: fn(),
	},
} satisfies Meta<typeof PlanChangeDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChargedNow: Story = {
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		await expect(
			within(element).getByRole("button", { name: "Pay $517.33" }),
		).toBeEnabled();
	},
};

export const Confirming: Story = {
	args: { isConfirming: true },
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		const body = within(element);
		const pay = body.getByRole("button", { name: "Paying…" });
		await expect(pay).toBeDisabled();
		await expect(pay).toHaveAttribute("aria-busy", "true");
		await expect(body.getByRole("button", { name: "Cancel" })).toBeDisabled();
		await expect(
			body.queryByRole("button", { name: "Close" }),
		).not.toBeInTheDocument();
	},
};

export const Dismissed: Story = {
	render: function Render(args) {
		const [change, setChange] = useState(args.change);
		return (
			<PlanChangeDialog
				{...args}
				change={change}
				onDismiss={() => setChange(null)}
			/>
		);
	},
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		await userEvent.click(
			within(element).getByRole("button", { name: "Cancel" }),
		);
		await waitFor(() =>
			expect(element).toHaveAttribute("data-state", "closed"),
		);
		await waitFor(() => expect(element).not.toBeInTheDocument());
	},
};

export const Paid: Story = {
	render: function Render(args) {
		const [state, setState] = useState({
			change: args.change,
			isConfirming: false,
		});
		return (
			<PlanChangeDialog
				{...args}
				{...state}
				onConfirm={async () => {
					setState((current) => ({ ...current, isConfirming: true }));
					await new Promise((resolve) => setTimeout(resolve));
					setState({ change: null, isConfirming: false });
				}}
			/>
		);
	},
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		await userEvent.click(
			within(element).getByRole("button", { name: "Pay $517.33" }),
		);
		await waitFor(() =>
			expect(element).toHaveAttribute("data-state", "closed"),
		);
		const body = within(element);
		await expect(body.getByRole("button", { name: "Paying…" })).toBeDisabled();
		await expect(
			body.queryByRole("button", { name: "Close" }),
		).not.toBeInTheDocument();
		await waitFor(() => expect(element).not.toBeInTheDocument());
	},
};
