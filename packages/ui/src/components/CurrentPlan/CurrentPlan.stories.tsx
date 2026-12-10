import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CatalogPlan } from "@superset/shared/billing";
import { expect, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { Button } from "../ui/button";
import { CurrentPlan } from "./CurrentPlan";

const PERIOD_END = new Date("2026-12-18T08:00:00.000Z");
const TEAM_MONTHLY: CatalogPlan = {
	id: "team_monthly",
	name: "Team",
	interval: "month",
	seatPrice: 60,
};

const meta = {
	title: "Billing/Current plan",
	component: CurrentPlan,
	decorators: [withSettingsShell],
	args: {
		plan: "pro",
		planName: "Team",
		periodEnd: PERIOD_END,
		catalogPlan: TEAM_MONTHLY,
		seats: 4,
		children: (
			<Button variant="outline" size="sm">
				Change plan
			</Button>
		),
	},
} satisfies Meta<typeof CurrentPlan>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without an amount from the server, the line gives the date alone. */
export const Renews: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Renews on Dec 18, 2026"),
		).toBeVisible();
	},
};

/** The server's next invoice: amount and date, plus usage when cloud hours are billed at renewal. */
export const NextCharge: Story = {
	args: {
		nextCharge: {
			amountDue: 24000,
			currency: "usd",
			date: PERIOD_END,
			plusUsage: true,
		},
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("$60 per user/month")).toBeVisible();
		await expect(
			canvas.getByText("Renews at $240 plus usage on Dec 18, 2026"),
		).toBeVisible();
	},
};

/** Yearly seats: the next invoice is monthly usage, so the server gives no amount. */
export const Yearly: Story = {
	args: {
		catalogPlan: {
			...TEAM_MONTHLY,
			id: "team_yearly",
			interval: "year",
			seatPrice: 576,
		},
		periodEnd: new Date("2027-11-18T08:00:00.000Z"),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("$576 per user, billed yearly"),
		).toBeVisible();
		await expect(canvas.getByText("Renews on Nov 18, 2027")).toBeVisible();
	},
};

/** Tax or a discount leaves cents, and then the cents show. */
export const ChargeWithCents: Story = {
	args: {
		nextCharge: {
			amountDue: 25920,
			currency: "usd",
			date: PERIOD_END,
			plusUsage: true,
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Renews at $259.20 plus usage on Dec 18, 2026",
			),
		).toBeVisible();
	},
};

export const Switches: Story = {
	args: { nextPlanName: "Pro", switchAt: PERIOD_END },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Switches to Pro on Dec 18, 2026"),
		).toBeVisible();
	},
};

/** A canceled plan says when it ends instead of when it renews. */
export const Cancels: Story = {
	args: { cancelAt: PERIOD_END },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Cancels on Dec 18, 2026")).toBeVisible();
		await expect(canvas.queryByText(/^Renews/)).not.toBeInTheDocument();
	},
};

/** The free plan names itself once and counts members. */
export const Free: Story = {
	args: {
		plan: "free",
		planName: null,
		periodEnd: null,
		catalogPlan: null,
		seats: null,
		members: 1,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Free plan")).toBeVisible();
		await expect(canvas.getByText("1 member")).toBeVisible();
		await expect(canvas.queryByText("Free")).not.toBeInTheDocument();
	},
};

/** Enterprise is sold by contract: no price or amount, and a way to reach us. */
export const Enterprise: Story = {
	args: {
		plan: "enterprise",
		planName: null,
		catalogPlan: null,
		seats: 6,
		nextCharge: {
			amountDue: 24000,
			currency: "usd",
			date: PERIOD_END,
			plusUsage: false,
		},
		children: (
			<Button variant="outline" size="sm">
				Contact us
			</Button>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Enterprise plan")).toBeVisible();
		await expect(canvas.getByText("6 seats")).toBeVisible();
		await expect(canvas.getByText("Renews on Dec 18, 2026")).toBeVisible();
		await expect(canvas.queryByText(/\$/)).not.toBeInTheDocument();
	},
};
