import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { STORY_NOW } from "@/lib/storybook/fixtures";
import type { PendingPlanChange } from "../../hooks/useBillingActions";
import { PlanChangeDialog } from "./PlanChangeDialog";

const PERIOD_END = Date.parse("2026-12-18T08:00:00.000Z");

const UPGRADE: PendingPlanChange = {
	options: {
		planId: "ultra_monthly",
		planName: "Ultra",
		annual: false,
		seats: 4,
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
		nextCycle: { startsAt: PERIOD_END, total: 800 },
		incoming: [{ planId: "ultra_monthly", effectiveAt: null }],
		redirectToCheckout: false,
	},
};

const DOWNGRADE: PendingPlanChange = {
	options: { planId: "pro_monthly", planName: "Pro", annual: false, seats: 4 },
	preview: {
		total: 0,
		currency: "USD",
		lineItems: [],
		nextCycle: { startsAt: PERIOD_END, total: 80 },
		incoming: [{ planId: "pro_monthly", effectiveAt: PERIOD_END }],
		redirectToCheckout: false,
	},
};

const CREDIT: PendingPlanChange = {
	options: { planId: "team_yearly", planName: "Team", annual: true, seats: 4 },
	preview: {
		total: -42.5,
		currency: "USD",
		lineItems: [
			{
				displayName: "Team seats, yearly",
				description: "4 seats from Nov 18, 2026 to Nov 18, 2027",
				total: 2304,
			},
			{
				displayName: "Ultra seats",
				description: "Unused time on 4 seats",
				total: -2346.5,
			},
		],
		incoming: [{ planId: "team_yearly", effectiveAt: null }],
		redirectToCheckout: false,
	},
};

const dialog = () => within(document.body).findByRole("dialog");

const meta = {
	title: "Settings/Billing/Plan change dialog",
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
		const body = within(element);
		await expect(body.getByText("Switch to Ultra")).toBeVisible();
		await expect(body.getByText("Due today")).toBeVisible();
		await expect(
			body.getByRole("button", { name: "Pay $517.33" }),
		).toBeEnabled();
	},
};

export const ScheduledSwitch: Story = {
	args: { change: DOWNGRADE },
	beforeEach: () => {
		const realNow = Date.now;
		Date.now = () => STORY_NOW.getTime();
		return () => {
			Date.now = realNow;
		};
	},
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		const body = within(element);
		await expect(body.getByText(/Nothing is charged today/)).toBeVisible();
		await expect(
			body.getByRole("button", { name: "Confirm switch" }),
		).toBeEnabled();
	},
};

export const CreditLeft: Story = {
	args: { change: CREDIT },
	play: async () => {
		const element = await dialog();
		await waitFor(() => expect(element).toBeVisible());
		const body = within(element);
		await expect(
			body.getByText(/\$42\.50 of credit goes toward your next invoices/),
		).toBeVisible();
		await expect(
			body.getByRole("button", { name: "Confirm switch" }),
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
