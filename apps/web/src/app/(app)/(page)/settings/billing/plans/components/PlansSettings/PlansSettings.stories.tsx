import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { expect, fireEvent, mocked, waitFor, within } from "storybook/test";
import { storyRouter } from "@/lib/storybook/next-navigation";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import {
	type ActivePlan,
	answerAutumn,
	FREE_PLAN,
	LIST_PLANS,
	MEMBER_MEMBERS,
	ORGANIZATIONS,
	OWNER_MEMBERS,
	TEAM_PLAN,
} from "../../../fixtures";
import { PlansSettings } from "./PlansSettings";

const answers = (activePlan: ActivePlan, more: Record<string, unknown> = {}) =>
	webParameters({
		pathname: "/settings/billing/plans",
		trpc: {
			"user.myOrganizations": ORGANIZATIONS,
			"organization.listMembers": OWNER_MEMBERS,
			"billing.activePlan": activePlan,
			...more,
		},
	});

const visible = (elements: HTMLElement[]) =>
	elements.find((element) => element.checkVisibility());

const meta = {
	title: "Settings/Billing/Plans settings",
	component: PlansSettings,
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	beforeEach: answerAutumn(LIST_PLANS),
	parameters: answers(FREE_PLAN),
} satisfies Meta<typeof PlansSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {
	parameters: webParameters({ trpc: { "billing.activePlan": PENDING } }),
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe("");
	},
};

export const FreePlan: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			visible(await canvas.findAllByRole("button", { name: /Upgrade/ })),
		).toBeVisible();
		await expect(canvas.getByText("Current plan")).toBeVisible();
		await expect(canvas.queryByText("Free plan")).not.toBeInTheDocument();
	},
};

const planAfterDelay = () => {
	let calls = 0;
	return () =>
		calls++ === 0
			? FREE_PLAN
			: new Promise((resolve) => setTimeout(() => resolve(FREE_PLAN), 150));
};

const planButtons = (canvasElement: HTMLElement) => [
	...canvasElement.querySelectorAll<HTMLButtonElement>("button[aria-busy]"),
];

export const RetryWhileRefreshing: Story = {
	decorators: [
		(Story) => (
			<div className="w-[600px]">
				<Story />
			</div>
		),
	],
	parameters: answers(FREE_PLAN, { "billing.activePlan": planAfterDelay() }),
	beforeEach: () => {
		let previews = 0;
		mocked(
			authClient.$fetch as unknown as (
				path: string,
			) => Promise<{ data: unknown; error: unknown }>,
		).mockImplementation((path) => {
			if (path === "/autumn/listPlans")
				return Promise.resolve({ data: LIST_PLANS[path], error: null });
			if (path === "/autumn/previewAttach" && previews++ > 0)
				return new Promise(() => {});
			return Promise.resolve({
				data: null,
				error: { status: 500, message: "Unavailable" },
			});
		});
	},
	play: async ({ canvasElement }) => {
		await waitFor(() => expect(planButtons(canvasElement)).toHaveLength(3));
		const [pro, team] = planButtons(canvasElement);
		if (!pro || !team) throw new Error("Plan buttons missing");
		fireEvent.click(pro);
		await waitFor(() => expect(team).toBeEnabled());
		fireEvent.click(team);
		await expect(team).toHaveAttribute("aria-busy", "true");
		await new Promise((resolve) => setTimeout(resolve, 250));
		await expect(team).toHaveAttribute("aria-busy", "true");
	},
};

export const PlansLoading: Story = {
	beforeEach: answerAutumn({ "/autumn/listPlans": PENDING }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Plans")).toBeVisible();
		const status = canvas.getByRole("status");
		await expect(status).toHaveTextContent("Loading plans");
		await expect(status.querySelector("div")).toBeNull();
	},
};

export const EnterpriseHasNoPlansPage: Story = {
	parameters: answers({
		...TEAM_PLAN,
		plan: "enterprise",
		autumnPlanId: null,
		planTier: "enterprise",
	} as ActivePlan),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(storyRouter.replace).toHaveBeenCalledWith("/settings/billing"),
		);
		await expect(canvas.queryByText("Plans")).not.toBeInTheDocument();
	},
};

export const TeamPlanOwner: Story = {
	parameters: answers(TEAM_PLAN),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Cancel plan" }),
		).toBeVisible();
		await expect(canvas.queryByText("Current plan")).not.toBeInTheDocument();
		await expect(canvas.queryByText("Team plan")).not.toBeInTheDocument();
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
			canvas.queryByRole("button", { name: "Cancel plan" }),
		).not.toBeInTheDocument();
	},
};

export const Member: Story = {
	parameters: answers(TEAM_PLAN, {
		"organization.listMembers": MEMBER_MEMBERS,
	}),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			visible(
				await canvas.findAllByText(
					"Only an organization owner can change the plan.",
				),
			),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Cancel plan" }),
		).not.toBeInTheDocument();
		await expect(canvas.getByText("Current plan")).toBeVisible();
	},
};

export const PlansLoadFailed: Story = {
	beforeEach: answerAutumn({}),
	play: async ({ canvasElement }) => {
		await expect(
			visible(
				await within(canvasElement).findAllByText("Could not load plans."),
			),
		).toBeVisible();
	},
};

export const CancelWithoutTable: Story = {
	parameters: answers({
		...TEAM_PLAN,
		billingProvider: "stripe",
	} as ActivePlan),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("button", { name: "Cancel plan" }),
		).toBeVisible();
		await expect(canvas.queryByText("Current plan")).not.toBeInTheDocument();
	},
};

export const CancelWhenPlansLoadFailed: Story = {
	beforeEach: answerAutumn({}),
	parameters: answers(TEAM_PLAN),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			visible(await canvas.findAllByText("Could not load plans.")),
		).toBeVisible();
		await expect(
			await canvas.findByRole("button", { name: "Cancel plan" }),
		).toBeVisible();
	},
};

export const MembersLoadFailed: Story = {
	parameters: answers(FREE_PLAN, {
		"organization.listMembers": trpcError("Members are unavailable"),
	}),
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("Could not load members."),
		).toBeVisible();
	},
};
