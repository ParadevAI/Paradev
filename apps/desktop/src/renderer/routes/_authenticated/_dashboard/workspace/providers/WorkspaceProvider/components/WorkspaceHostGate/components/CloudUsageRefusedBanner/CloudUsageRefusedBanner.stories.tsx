import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { expect, within } from "storybook/test";
import { CloudUsageRefusedBanner } from "./CloudUsageRefusedBanner";

function refusal(
	key: "usageLimitReached" | "cloudNeedsPaidPlan",
	next?: "buy" | "upgrade",
) {
	return {
		data: {
			i18nKey: `serverError.cloudWorkspace.${key}`,
			i18nParams: { next },
		},
	};
}

const meta = {
	component: CloudUsageRefusedBanner,
	args: {
		workspaceId: "workspace-1",
		error: refusal("usageLimitReached", "upgrade"),
	},
	decorators: [
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
	],
} satisfies Meta<typeof CloudUsageRefusedBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UsedUpOnPro: Story = {
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("link", { name: "Upgrade to Team" });
	},
};

export const UsedUpWhereCreditsAreSold: Story = {
	args: { error: refusal("usageLimitReached", "buy") },
	decorators: [
		withUpgradeAction({ kind: "upgrade", planName: "Ultra", inApp: true }),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("link", { name: "Buy credits" }),
		).toHaveAttribute("href", "/settings/billing");
		await expect(canvas.queryByRole("link", { name: /Upgrade/ })).toBeNull();
	},
};

export const FreePlan: Story = {
	args: { error: refusal("cloudNeedsPaidPlan") },
	decorators: [
		withUpgradeAction({ kind: "upgrade", planName: "Pro", inApp: true }),
	],
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByRole("link", { name: "Upgrade to Pro" });
	},
};

export const NotTheOwner: Story = {
	args: { error: refusal("usageLimitReached", "buy") },
	decorators: [withUpgradeAction({ kind: "ask-owner" })],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole("link", { name: "Billing" }),
		).toHaveAttribute("href", "/settings/billing");
		await expect(
			canvas.queryByRole("link", { name: /Buy|Upgrade/ }),
		).toBeNull();
	},
};
