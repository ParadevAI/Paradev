import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ActivityMenuHeader } from "./ActivityMenuHeader";

const meta = {
	component: ActivityMenuHeader,
	args: {
		title: "PARA-4453 chat right panel",
		onHide: fn(),
	},
	decorators: [
		(Story) => (
			<div className="w-80 rounded-xl border border-border/60 bg-popover p-1 text-popover-foreground shadow-sm">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ActivityMenuHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NothingToShip: Story = {};

export const WithShipActions: Story = {
	args: {
		shipActions: {
			canCommit: true,
			canPush: false,
			canCreatePr: true,
			hasCommitsAhead: true,
			isBusy: false,
			onOpenView: fn(),
			onPush: fn(),
			onNoCommitsAhead: fn(),
		},
	},
};

export const LongTitle: Story = {
	args: {
		title:
			"Make the chat right panel easier to hide and show session status and resource usage",
	},
};
