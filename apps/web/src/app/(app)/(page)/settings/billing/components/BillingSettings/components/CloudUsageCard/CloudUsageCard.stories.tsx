import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { STORY_ORGANIZATION_ID } from "@/lib/storybook/fixtures";
import { webParameters } from "@/lib/storybook/story-context";
import { CLOUD_PERIODS } from "../../../../../fixtures";
import { BILLING_CLOUD_USAGE } from "../../../../fixtures";
import { CloudUsageCard } from "./CloudUsageCard";

const meta = {
	title: "Settings/Billing/Cloud usage card",
	component: CloudUsageCard,
	args: {
		organizationId: STORY_ORGANIZATION_ID,
		canBuy: true,
		showBalance: true,
		isBuyOpen: false,
		onBuyOpenChange: fn(),
		onEditPaymentMethod: fn(),
		showUsageLink: true,
	},
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({
		trpc: {
			"billing.cloudUsage": BILLING_CLOUD_USAGE,
			"cloud.periods.list": CLOUD_PERIODS,
		},
	}),
} satisfies Meta<typeof CloudUsageCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Owner: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("link", { name: "Cloud usage" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Buy credits" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Auto top-up" }),
		).toBeVisible();
	},
};

export const AdminWithoutUsagePage: Story = {
	args: { canBuy: false, showUsageLink: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText(/used/)).toBeVisible();
		await expect(canvas.queryByRole("link")).not.toBeInTheDocument();
		await expect(canvas.getByText("Credit balance")).toBeVisible();
		await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
	},
};
