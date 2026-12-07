import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { expect, within } from "storybook/test";
import { MarketplaceNotice } from "./MarketplaceNotice";

const meta = {
	title: "AWS Marketplace/Notice",
	component: MarketplaceNotice,
	args: {
		title: "Your AWS Marketplace subscription is active",
		description: "It is linked to Northwind Labs.",
	},
} satisfies Meta<typeof MarketplaceNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithAction: Story = {
	args: {
		children: (
			<Button asChild variant="outline">
				<a href="/">Return to dashboard</a>
			</Button>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", {
				name: "Your AWS Marketplace subscription is active",
			}),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Return to dashboard" }),
		).toBeVisible();
	},
};

export const WithoutAction: Story = {
	args: {
		title: "We couldn't confirm your AWS Marketplace subscription",
		description:
			"This link has expired. Open Paradev again from your AWS Marketplace subscription.",
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/This link has expired/),
		).toBeVisible();
	},
};
