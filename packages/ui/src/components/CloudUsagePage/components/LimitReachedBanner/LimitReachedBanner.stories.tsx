import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { withSettingsShell } from "../../fixtures";
import { LimitReachedBanner } from "./LimitReachedBanner";

/** Shown above the usage card on Billing settings when cloud workspaces cannot start. */
const meta = {
	title: "Cloud usage/Usage stopped banner",
	component: LimitReachedBanner,
	decorators: [
		(Story) => (
			<div className="max-w-xl">
				<Story />
			</div>
		),
		withSettingsShell,
	],
	args: { resetsAt: "2026-12-18T08:00:00.000Z", buyer: "viewer" },
} satisfies Meta<typeof LimitReachedBanner>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CanBuy: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/or until you buy credits\.$/),
		).toBeVisible();
	},
};

export const AskOwner: Story = { args: { buyer: "owner" } };

export const NoCredits: Story = { args: { buyer: null } };
