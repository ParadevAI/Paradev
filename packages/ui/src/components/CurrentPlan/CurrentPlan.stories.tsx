import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { Button } from "../ui/button";
import { CurrentPlan } from "./CurrentPlan";

const PERIOD_END = new Date("2026-12-18T08:00:00.000Z");

const meta = {
	title: "Billing/Current plan",
	component: CurrentPlan,
	decorators: [withSettingsShell],
	args: {
		plan: "pro",
		planName: "Team",
		periodEnd: PERIOD_END,
		children: (
			<Button variant="outline" size="sm">
				Change plan
			</Button>
		),
	},
} satisfies Meta<typeof CurrentPlan>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Renews: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Renews Dec 18, 2026."),
		).toBeVisible();
	},
};

export const Switches: Story = {
	args: { nextPlanName: "Pro", switchAt: PERIOD_END },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Switches to Pro on Dec 18, 2026."),
		).toBeVisible();
	},
};

/** A canceled plan says when it ends instead of when it renews. */
export const Cancels: Story = {
	args: { cancelAt: PERIOD_END },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Cancels Dec 18, 2026.")).toBeVisible();
		await expect(canvas.queryByText(/^Renews/)).not.toBeInTheDocument();
	},
};

/** The free plan has no name from billing and no renewal line. */
export const Free: Story = {
	args: { plan: "free", planName: null, periodEnd: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Free plan")).toBeVisible();
		await expect(canvas.queryByText(/^Renews/)).not.toBeInTheDocument();
	},
};
