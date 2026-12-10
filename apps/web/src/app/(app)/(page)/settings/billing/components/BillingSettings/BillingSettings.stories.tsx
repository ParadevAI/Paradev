import type { Meta, StoryObj } from "@storybook/react-vite";
import { COMPANY } from "@superset/shared/constants";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import {
	CLOUD_PERIODS,
	MEMBER_CLOUD_PERIODS,
	TOPPED_UP_CLOUD_PERIODS,
	UNLIMITED_CLOUD_PERIODS,
	USED_UP_CLOUD_PERIODS,
} from "../../../fixtures";
import {
	type ActivePlan,
	ADMIN_MEMBERS,
	answerAutumn,
	answerCreditQuote,
	BILLING_CLOUD_USAGE,
	BILLING_DETAILS,
	FREE_PLAN,
	INVOICES,
	LIST_PLANS,
	MEMBER_MEMBERS,
	ORGANIZATIONS,
	OWNER_MEMBERS,
	PRO_PLAN,
	PRO_USED_UP_CLOUD_USAGE,
	TEAM_PLAN,
	TEAM_UPCOMING_CHARGE,
	TEAM_YEARLY_PLAN,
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
			"billing.upcomingCharge": null,
			"billing.details": BILLING_DETAILS,
			"billing.invoices": INVOICES,
			"billing.creditQuote": answerCreditQuote,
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
		await expect(canvasElement.textContent).toBe("");
	},
};

export const LoadFailed: Story = {
	parameters: answers(FREE_PLAN, {
		"billing.activePlan": trpcError("Plan service unavailable"),
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Could not load billing."),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Retry" })).toBeVisible();
		await expect(
			canvas.queryByText(/Plan service unavailable/),
		).not.toBeInTheDocument();
	},
};

const SOLO_OWNER = OWNER_MEMBERS.slice(0, 1);

/** A free organization has one member and no cloud allowance. */
export const FreePlan: Story = {
	parameters: answers(FREE_PLAN, {
		"organization.listMembers": SOLO_OWNER,
		"billing.cloudUsage": null,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Free plan")).toBeVisible();
		await expect(canvas.getByText("1 member")).toBeVisible();
		await expect(canvas.queryByText("Free")).not.toBeInTheDocument();
		await expect(await canvas.findByText("Upgrade to Pro")).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Upgrade" })).toBeVisible();
		await expect(
			canvas.queryByRole("link", { name: "Upgrade" }),
		).not.toBeInTheDocument();
		await expect(
			canvas.getByRole("link", { name: "All plans" }),
		).toHaveAttribute("href", "/settings/billing/plans");
		await expect(
			canvas.queryByRole("link", { name: "Compare plans" }),
		).not.toBeInTheDocument();
		await expect(canvas.queryByText("Cloud usage")).not.toBeInTheDocument();
		await expect(canvas.queryByText("Plans")).not.toBeInTheDocument();
		await expect(canvas.queryByText("Northwind Labs")).not.toBeInTheDocument();
		await expect(canvas.queryByText("Billing details")).not.toBeInTheDocument();
		await expect(await canvas.findByText("Recent invoices")).toBeVisible();
	},
};

/** An owner sees the invoices section before the first invoice. */
export const FreeNoInvoices: Story = {
	parameters: answers(FREE_PLAN, {
		"organization.listMembers": SOLO_OWNER,
		"billing.invoices": [],
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("No invoices yet."),
		).toBeVisible();
	},
};

/** Pro, four seats at $20 a month. */
export const ProPlan: Story = {
	parameters: answers(PRO_PLAN, {
		"billing.cloudUsage": {
			...BILLING_CLOUD_USAGE,
			pack: null,
			creditsUsd: null,
		},
		"billing.upcomingCharge": { ...TEAM_UPCOMING_CHARGE, amountDue: 8000 },
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("$20 per user/month")).toBeVisible();
		await expect(
			await canvas.findByText("Renews at $80 plus usage on Dec 18, 2026"),
		).toBeVisible();
		await expect(canvas.getByText("4 seats")).toBeVisible();
		await expect(await canvas.findByText("Upgrade to Team")).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Change plan" }),
		).toBeVisible();
	},
};

/** The top plan has nothing to upgrade to. */
export const UltraPlan: Story = {
	parameters: answers(
		{
			...TEAM_PLAN,
			autumnPlanId: "ultra_monthly",
			planTier: "ultra",
		} as ActivePlan,
		{
			"billing.cloudUsage": BILLING_CLOUD_USAGE,
			"billing.upcomingCharge": { ...TEAM_UPCOMING_CHARGE, amountDue: 80000 },
			"cloud.periods.list": CLOUD_PERIODS,
		},
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("$200 per user/month")).toBeVisible();
		await expect(canvas.queryByText(/^Upgrade to/)).not.toBeInTheDocument();
	},
};

export const TeamPlanOwner: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.cloudUsage": BILLING_CLOUD_USAGE,
		"billing.upcomingCharge": TEAM_UPCOMING_CHARGE,
		"cloud.periods.list": CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Team plan")).toBeVisible();
		await expect(
			await canvas.findByText("Renews at $240 plus usage on Dec 18, 2026"),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "All plans" }),
		).toHaveAttribute("href", "/settings/billing/plans");
		await expect(
			await canvas.findByRole("button", { name: "Buy credits" }),
		).toBeVisible();
		await expect(canvas.getByText("$0.00")).toBeVisible();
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

export const TeamYearly: Story = {
	parameters: answers(TEAM_YEARLY_PLAN, {
		"billing.cloudUsage": BILLING_CLOUD_USAGE,
		"cloud.periods.list": CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("$576 per user, billed yearly"),
		).toBeVisible();
		await expect(
			await canvas.findByText("Renews on Nov 18, 2027"),
		).toBeVisible();
	},
};

/** Bought credits left as the figure; the check line while auto top-up is on. */
export const CreditBalance: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.cloudUsage": TOPPED_UP_CLOUD_USAGE,
		"cloud.periods.list": TOPPED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Credit balance")).toBeVisible();
		await expect(canvas.getByText("$30.00")).toBeVisible();
		await expect(await canvas.findByText("Bought credits")).toBeVisible();
		await expect(
			canvas.getByText(
				"When the whole balance (allowance and credits) falls below $15, add $60.",
			),
		).toBeVisible();
	},
};

/** An admin who is not an owner: the balance and the check line, no buttons. */
export const Admin: Story = {
	parameters: answers(TEAM_PLAN, {
		"organization.listMembers": ADMIN_MEMBERS,
		"billing.cloudUsage": TOPPED_UP_CLOUD_USAGE,
		"billing.upcomingCharge": TEAM_UPCOMING_CHARGE,
		"cloud.periods.list": TOPPED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("$30.00")).toBeVisible();
		await expect(
			canvas.getByText(/falls below \$15, add \$60\.$/),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Buy credits" }),
		).not.toBeInTheDocument();
	},
};

/** The banner's Buy credits opens the buy dialog. */
export const UsedUp: Story = {
	parameters: answers(TEAM_PLAN, {
		"billing.cloudUsage": USED_UP_CLOUD_USAGE,
		"cloud.periods.list": USED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/or until you buy credits\.$/),
		).toBeVisible();
		const [bannerButton] = canvas.getAllByRole("button", {
			name: "Buy credits",
		});
		if (!bannerButton) throw new Error("No Buy credits button");
		await userEvent.click(bannerButton);
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
	},
};

export const UsedUpAdmin: Story = {
	parameters: answers(TEAM_PLAN, {
		"organization.listMembers": ADMIN_MEMBERS,
		"billing.cloudUsage": USED_UP_CLOUD_USAGE,
		"cloud.periods.list": USED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/Ask an owner to buy credits\.$/),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Buy credits" }),
		).not.toBeInTheDocument();
	},
};

/** Pro sells no credits: the banner offers Team and there is no Credit balance. */
export const ProUsedUp: Story = {
	parameters: answers(PRO_PLAN, {
		"billing.cloudUsage": PRO_USED_UP_CLOUD_USAGE,
		"cloud.periods.list": USED_UP_CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(/or until you upgrade to Team\.$/),
		).toBeVisible();
		await expect(
			await canvas.findByRole("button", { name: "Upgrade to Team" }),
		).toBeVisible();
		await expect(canvas.queryByText("Credit balance")).not.toBeInTheDocument();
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
		await expect(canvas.getByText("Cancels on Dec 18, 2026")).toBeVisible();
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

/** The server states no renewal amount while a payment is failing. */
export const PaymentFailed: Story = {
	parameters: answers({ ...TEAM_PLAN, status: "past_due" } as ActivePlan, {
		"billing.cloudUsage": BILLING_CLOUD_USAGE,
		"cloud.periods.list": CLOUD_PERIODS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Renews on Dec 18, 2026"),
		).toBeVisible();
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
		"billing.cloudUsage": null,
		"cloud.periods.list": MEMBER_CLOUD_PERIODS,
		"billing.invoices": INVOICES.map((invoice) => ({
			...invoice,
			hostedInvoiceUrl: null,
		})),
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("link", { name: "Change plan" }),
		).toBeVisible();
		await expect(canvas.queryByText("Billing details")).not.toBeInTheDocument();
		await expect(await canvas.findByText("Recent invoices")).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Pay now" }),
		).not.toBeInTheDocument();
		await expect(canvas.queryByText("Credit balance")).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole("link", { name: "View usage" }),
		).not.toBeInTheDocument();
	},
};

/** A member is not shown an empty invoices section. */
export const MemberNoInvoices: Story = {
	parameters: answers(TEAM_PLAN, {
		"organization.listMembers": MEMBER_MEMBERS,
		"billing.invoices": [],
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Team plan")).toBeVisible();
		await expect(canvas.queryByText("Recent invoices")).not.toBeInTheDocument();
	},
};

export const Enterprise: Story = {
	parameters: answers(
		{
			...TEAM_PLAN,
			plan: "enterprise",
			autumnPlanId: null,
			planTier: "enterprise",
		} as ActivePlan,
		{
			"billing.cloudUsage": { ...BILLING_CLOUD_USAGE, creditsUsd: null },
			"cloud.periods.list": UNLIMITED_CLOUD_PERIODS,
		},
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Enterprise plan")).toBeVisible();
		await expect(await canvas.findByText("4 seats")).toBeVisible();
		await expect(canvas.queryByText(/^Renews at/)).not.toBeInTheDocument();
		await expect(
			canvas.queryByText("Managed by your organization admin."),
		).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole("link", { name: "Change plan" }),
		).not.toBeInTheDocument();
		for (const contactUs of canvas.getAllByRole("link", {
			name: "Contact us",
		})) {
			await expect(contactUs).toHaveAttribute("href", COMPANY.MAIL_TO);
		}
		await expect(await canvas.findByText("Billing details")).toBeVisible();
		await expect(await canvas.findByText("Recent invoices")).toBeVisible();
		await expect(
			await canvas.findByRole("link", { name: "View usage" }),
		).toBeVisible();
		await expect(canvas.queryByText("Credit balance")).not.toBeInTheDocument();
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
