import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { expect, fn, within } from "storybook/test";
import { CATALOG } from "../../../../../fixtures";
import { PlanList } from "./PlanList";

const meta = {
	title: "Settings/Billing/Plan list",
	component: PlanList,
	args: {
		catalog: CATALOG,
		onFreePlan: true,
		currentFamily: null,
		subscriptionInterval: null,
		isYearly: true,
		onYearlyChange: fn(),
		highlightedFamily: null,
		canChangePlan: true,
		isBusy: false,
		loadFailed: false,
		onRetry: fn(),
		onSelect: fn(),
	},
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof PlanList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FreePlanOwner: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Upgrade your plan")).toBeVisible();
		await expect(
			canvas.getAllByRole("button", { name: "Upgrade" }),
		).toHaveLength(3);
	},
};

export const BilledMonthly: Story = {
	args: { isYearly: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Billed monthly")).toBeVisible();
		await expect(canvas.getByText(/\$60 per user\/month/)).toBeVisible();
	},
};

export const OnTeamPlan: Story = {
	args: {
		onFreePlan: false,
		currentFamily: "team",
		subscriptionInterval: "month",
		isYearly: false,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Change plan")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Current plan" }),
		).toBeDisabled();
		await expect(
			canvas.getAllByRole("button", { name: "Switch plan" }),
		).toHaveLength(2);
	},
};

export const IntervalChange: Story = {
	args: {
		onFreePlan: false,
		currentFamily: "team",
		subscriptionInterval: "month",
		isYearly: true,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Change to Annual" }),
		).toBeEnabled();
	},
};

export const IntervalChangeWithAction: Story = {
	args: {
		...IntervalChange.args,
		currentPlanAction: <Button size="sm">Cancel plan</Button>,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Change to Annual" }),
		).toBeEnabled();
		await expect(
			canvas.queryByRole("button", { name: "Cancel plan" }),
		).not.toBeInTheDocument();
	},
};

export const CurrentPlanAction: Story = {
	args: {
		...OnTeamPlan.args,
		currentPlanAction: <Button size="sm">Cancel plan</Button>,
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Cancel plan" }),
		).toBeVisible();
	},
};

export const HighlightedPlan: Story = {
	args: { highlightedFamily: "ultra" },
	play: async ({ canvasElement }) => {
		const row = within(canvasElement)
			.getByText("Ultra")
			.closest(".bg-accent\\/60");
		await expect(row).toBeVisible();
	},
};

export const Busy: Story = {
	args: { isBusy: true, pendingFamily: "team" },
	play: async ({ canvasElement }) => {
		const buttons = within(canvasElement).getAllByRole("button", {
			name: "Upgrade",
		});
		for (const button of buttons) {
			await expect(button).toBeDisabled();
		}
		await expect(
			buttons.filter((button) => button.getAttribute("aria-busy") === "true"),
		).toEqual([
			within(canvasElement)
				.getByText("Team")
				.closest(".p-4")
				?.querySelector("button"),
		]);
	},
};

export const NotOwner: Story = {
	args: { canChangePlan: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/Only an organization owner can change the plan/),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Upgrade" }),
		).not.toBeInTheDocument();
	},
};

export const LoadFailed: Story = {
	args: { catalog: [], loadFailed: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Could not load plans.")).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Retry" })).toBeVisible();
	},
};
