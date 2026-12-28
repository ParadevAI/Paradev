import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { withUpgradeAction } from "renderer/lib/storybook/StoryUpgradeAction";
import { within } from "storybook/test";
import { SeatLimitNotice } from "./SeatLimitNotice";

const meta = {
	component: SeatLimitNotice,
	args: { limit: 5, scheduled: false },
	decorators: [
		(Story) => (
			<StoryRouter>
				<Story />
			</StoryRouter>
		),
	],
} satisfies Meta<typeof SeatLimitNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PlanIsFull: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Your plan allows 5 members.");
	},
};

export const NextPlanIsFull: Story = {
	args: { scheduled: true },
	decorators: [withUpgradeAction({ kind: "manage" })],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Your next plan allows 5 members.");
	},
};
