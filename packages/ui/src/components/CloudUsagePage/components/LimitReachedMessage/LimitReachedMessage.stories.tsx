import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { withSettingsShell } from "../../fixtures";
import { LimitReachedMessage } from "./LimitReachedMessage";

/** The text of the Billing page's banner when cloud workspaces cannot start. */
const meta = {
	title: "Cloud usage/Usage stopped message",
	component: LimitReachedMessage,
	decorators: [
		(Story) => (
			<p className="max-w-xl text-sm">
				<Story />
			</p>
		),
		withSettingsShell,
	],
	args: {
		resetsAt: "2026-12-18T08:00:00.000Z",
		isOwner: true,
		action: { kind: "buy" },
	},
} satisfies Meta<typeof LimitReachedMessage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OwnerBuy: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/or until you buy credits\.$/),
		).toBeVisible();
	},
};

export const OwnerUpgrade: Story = {
	args: { action: { kind: "upgrade", planName: "Team" } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/or until you upgrade to Team\.$/),
		).toBeVisible();
	},
};

export const AskOwner: Story = { args: { isOwner: false } };

export const NoAction: Story = { args: { action: null } };
