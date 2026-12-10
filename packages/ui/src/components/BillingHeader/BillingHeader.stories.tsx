import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { PageLink } from "../PageLink";
import { BillingHeader } from "./BillingHeader";

const meta = {
	title: "Billing/Billing header",
	component: BillingHeader,
	decorators: [withSettingsShell],
	args: {
		contactLink: <a href="mailto:support@example.com">Contact us</a>,
		plansLink: (
			<PageLink>
				<a href="#plans">All plans</a>
			</PageLink>
		),
	},
} satisfies Meta<typeof BillingHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("link", { name: "Contact us" }),
		).toHaveAttribute("href", "mailto:support@example.com");
		await expect(canvas.getByRole("link", { name: "All plans" })).toBeVisible();
	},
};
