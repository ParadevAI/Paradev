import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { PageLink } from "../PageLink";
import { BillingHeader } from "./BillingHeader";

const meta = {
	title: "Billing/Billing header",
	component: BillingHeader,
	decorators: [withSettingsShell],
	args: {
		onContact: fn(),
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
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Contact us" }));
		await expect(args.onContact).toHaveBeenCalled();
		await expect(canvas.getByRole("link", { name: "All plans" })).toBeVisible();
	},
};
