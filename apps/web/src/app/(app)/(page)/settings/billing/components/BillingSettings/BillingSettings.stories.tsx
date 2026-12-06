import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import { CLOUD_PERIODS, USED_UP_CLOUD_PERIODS } from "../../../fixtures";
import {
	type ActivePlan,
	answerAutumn,
	BILLING_CLOUD_USAGE,
	BILLING_DETAILS,
	FREE_PLAN,
	INVOICES,
	LIST_PLANS,
	MEMBER_MEMBERS,
	ORGANIZATIONS,
	OWNER_MEMBERS,
	TEAM_PLAN,
	TOPPED_UP_CLOUD_USAGE,
	USED_UP_CLOUD_USAGE,
} from "../../fixtures";
import { BillingSettings } from "./BillingSettings";

const answers = (activePlan: ActivePlan, more: Record<string, unknown> = {}) =>
	webParameters({
		pathname: "/settings/billing",
		trpc: {
			"user.myOrganizations": ORGANIZATIONS,
			"organization.listMembers": OWNER_MEMBERS,
			"billing.activePlan": activePlan,
			"billing.cloudUsage": null,
			"billing.details": BILLING_DETAILS,
			"billing.invoices": INVOICES,
			...more,
		},
	});

const meta = {
	title: "Settings/Billing/Billing settings",
	component: BillingSettings,
	args: { cloudUsageEnabled: true },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	beforeEach: answerAutumn(LIST_PLANS),
	parameters: answers(FREE_PLAN),
} satisfies Meta<typeof BillingSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
	parameters: webParameters({ trpc: { "billing.activePlan": PENDING } }),
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("Loading...")).toBeVisible();
	},
};

export const FreePlan: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Free plan")).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Change plan" }),
		).toHaveAttribute("href", "/settings/billing/plans");
		await expect(canvas.queryByText("Plans")).not.toBeInTheDocument();
		await expect(canvas.getByText("Northwind Labs")).toBeVisible();
	},
};

export const TeamPlanOwner: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.cloudUsage": BILLING_CLOUD_USAGE,
		"cloud.periods.list": CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Team plan")).toBeVisible();
		await expect(
			await canvas.findByRole("button", { name: "Buy GB-hours" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Change plan" }),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Cancel plan" }),
		).not.toBeInTheDocument();
		await expect(await canvas.findByText("Billing details")).toBeVisible();
		await expect(
			await canvas.findByRole("button", { name: "Pay now" }),
		).toBeVisible();
	},
};

/** Bought credits left, and auto top-up paired with the whole balance it watches. */
export const CreditBalance: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.cloudUsage": TOPPED_UP_CLOUD_USAGE,
		"cloud.periods.list": CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("$30 left")).toBeVisible();
		await expect(
			canvas.getByText(
				"When the whole balance (allowance and credits) falls below $15, add $60.",
			),
		).toBeVisible();
		await expect(canvas.getByText("Whole balance now: $254.83")).toBeVisible();
	},
};

/** Stopped at the overage cap: the banner, and the whole balance below zero on purpose. */
export const UsedUp: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.cloudUsage": USED_UP_CLOUD_USAGE,
		"cloud.periods.list": USED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Cloud allowance used up"),
		).toBeVisible();
		await expect(canvas.getByText(/or until you buy credits\.$/)).toBeVisible();
		await expect(canvas.getByText("-$300")).toBeVisible();
	},
};

export const UsedUpMember: Story = {
	parameters: answers(TEAM_PLAN, {
		"organization.listMembers": MEMBER_MEMBERS,
		"billing.cloudUsage": USED_UP_CLOUD_USAGE,
		"cloud.periods.list": USED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/Ask an owner to buy credits\.$/),
		).toBeVisible();
	},
};

export const CancelScheduled: Story = {
	parameters: answers({
		...TEAM_PLAN,
		cancelAt: new Date("2026-12-18T08:00:00.000Z"),
	} as ActivePlan),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Restore plan" }),
		).toBeVisible();
		await expect(
			canvas.getByText(/downgrades to Free at the end of the billing period/),
		).toBeVisible();
	},
};

export const SwitchScheduled: Story = {
	parameters: answers({
		...TEAM_PLAN,
		scheduledPlanId: "pro_monthly",
		scheduledAt: new Date("2026-12-18T08:00:00.000Z"),
	} as ActivePlan),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Keep Team" }),
		).toBeVisible();
		await expect(canvas.getByText(/Switches to Pro on/)).toBeVisible();
	},
};

export const PaymentFailed: Story = {
	parameters: answers({ ...TEAM_PLAN, status: "past_due" } as ActivePlan),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/Your last payment failed/),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Update payment method" }),
		).toBeVisible();
	},
};

export const Member: Story = {
	parameters: answers(TEAM_PLAN, {
		"organization.listMembers": MEMBER_MEMBERS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("link", { name: "Change plan" }),
		).toBeVisible();
		await expect(canvas.queryByText("Billing details")).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole("button", { name: "Pay now" }),
		).not.toBeInTheDocument();
	},
};

export const Enterprise: Story = {
	parameters: answers({
		...TEAM_PLAN,
		plan: "enterprise",
		autumnPlanId: null,
		planTier: "enterprise",
	} as ActivePlan),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Enterprise plan")).toBeVisible();
		await expect(
			canvas.getByText("Managed by your organization admin."),
		).toBeVisible();
		await expect(
			canvas.queryByRole("link", { name: "Change plan" }),
		).not.toBeInTheDocument();
	},
};

export const BillingPortalFails: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.portal": trpcError("Stripe is unavailable"),
	}),
	play: async ({ canvasElement }) => {
		const [editDetails] = await within(canvasElement).findAllByRole("button", {
			name: "Edit",
		});
		if (!editDetails) throw new Error("No Edit button");
		await userEvent.click(editDetails);
		await waitFor(() =>
			expect(
				within(document.body).getByText(
					"Could not open billing. Please try again.",
				),
			).toBeVisible(),
		);
	},
};
