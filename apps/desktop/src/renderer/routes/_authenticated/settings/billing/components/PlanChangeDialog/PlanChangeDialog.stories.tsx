import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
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

const NOW = new Date("2026-11-18T08:00:00.000Z");

const SCHEDULED: PendingPlanChange = {
	options: {
		planId: "team_monthly",
		planName: "Team",
		annual: false,
		seats: 4,
		source: "billing_plans",
	},
	preview: {
		total: 0,
		currency: "USD",
		lineItems: [],
		nextCycle: { startsAt: Date.parse("2026-12-18T08:00:00.000Z"), total: 176 },
		incoming: [
			{
				planId: "team_monthly",
				effectiveAt: Date.parse("2026-12-18T08:00:00.000Z"),
			},
		],
		redirectToCheckout: false,
	},
};

const CREDIT: PendingPlanChange = {
	options: { ...SCHEDULED.options },
	preview: {
		total: -120,
		currency: "USD",
		lineItems: [
			{
				displayName: "Team seats",
				description: "4 seats from Nov 18 to Dec 18",
				total: 176,
			},
			{
				displayName: "Ultra seats",
				description: "Unused time on 4 seats",
				total: -296,
			},
		],
		nextCycle: { startsAt: Date.parse("2026-12-18T08:00:00.000Z"), total: 176 },
		incoming: [{ planId: "team_monthly", effectiveAt: null }],
		redirectToCheckout: false,
	},
};

const dialog = () => within(document.body).findByRole("dialog");

const meta = {
	component: PlanChangeDialog,
	beforeEach: () => freezeTime(NOW),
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

/** A switch that starts at the next renewal charges nothing today and shows no line items. */
export const ScheduledSwitch: Story = {
	args: { change: SCHEDULED },
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		const body = within(element);
		await expect(body.getByText(/Nothing is charged today\.$/)).toBeVisible();
		await expect(body.queryByText("Due today")).not.toBeInTheDocument();
		await expect(
			body.getByRole("button", { name: "Confirm switch" }),
		).toBeEnabled();
	},
};

export const Switching: Story = {
	args: { change: SCHEDULED, isConfirming: true },
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		await expect(
			within(element).getByRole("button", { name: "Switching…" }),
		).toBeDisabled();
	},
};

/** A change that costs less than the unused time leaves a credit and asks to confirm, not to pay. */
export const LeavesCredit: Story = {
	args: { change: CREDIT },
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		const body = within(element);
		await expect(
			body.getByText("$120.00 of credit goes toward your next invoices."),
		).toBeVisible();
		await expect(
			body.getByRole("button", { name: "Confirm switch" }),
		).toBeEnabled();
	},
};
