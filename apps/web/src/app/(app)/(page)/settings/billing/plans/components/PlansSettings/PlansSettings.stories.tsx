import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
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

export const PlansLoading: Story = {
	beforeEach: answerAutumn({ "/autumn/listPlans": PENDING }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Plans")).toBeVisible();
		await expect(
			canvas.getByRole("status", { name: "Loading plans" }),
		).toBeVisible();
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
