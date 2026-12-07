import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { Button } from "../ui/button";
import { PlanRow } from "./PlanRow";

const PERIOD_END = new Date("2026-12-18T08:00:00.000Z");

const meta = {
	title: "Billing/Plan row",
	component: PlanRow,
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
} satisfies Meta<typeof PlanRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Renews: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("Renews Dec 18, 2026."),
		).toBeVisible();
	},
};

export const Cancels: Story = {
	args: { cancelAt: PERIOD_END },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Cancels Dec 18, 2026.")).toBeVisible();
		await expect(canvas.queryByText(/^Renews/)).not.toBeInTheDocument();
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

export const Free: Story = {
	args: { plan: "free", planName: null, periodEnd: null },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Free plan")).toBeVisible();
	},
};

export const Enterprise: Story = {
	args: { plan: "enterprise", planName: null, children: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Enterprise plan")).toBeVisible();
		await expect(canvas.queryByText(/^Renews/)).not.toBeInTheDocument();
	},
};
