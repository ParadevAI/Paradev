import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { withSettingsShell } from "../CloudUsagePage/fixtures";
import { LimitReachedBanner } from "./LimitReachedBanner";

const meta = {
	title: "Billing/Limit reached banner",
	component: LimitReachedBanner,
	decorators: [withSettingsShell],
	args: {
		resetsAt: "2027-01-01T00:00:00Z",
		isOwner: true,
		action: { kind: "upgrade", planName: "Team" },
		isBusy: false,
		onAction: fn(),
	},
} satisfies Meta<typeof LimitReachedBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Owner: Story = {
	play: async ({ args, canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Upgrade to Team" }),
		);
		await expect(args.onAction).toHaveBeenCalledOnce();
	},
};

export const NotOwner: Story = {
	args: { isOwner: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole("button"),
		).not.toBeInTheDocument();
	},
};
