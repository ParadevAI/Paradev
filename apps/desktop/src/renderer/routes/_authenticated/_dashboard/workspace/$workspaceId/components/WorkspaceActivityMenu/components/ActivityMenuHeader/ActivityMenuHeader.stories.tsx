import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ActivityMenuHeader } from "./ActivityMenuHeader";

const meta = {
	component: ActivityMenuHeader,
	args: {
		title: "PARA-4453 chat right panel",
		variant: "docked",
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

export const Floating: Story = {
	args: { variant: "floating" },
};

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
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "Workspace activity actions",
			}),
		);
		const menu = await within(document.body).findByRole("menu");
		await waitFor(() => expect(menu).toBeVisible());
		await expect(
			within(menu).queryByRole("menuitem", {
				name: "Hide workspace activity",
			}),
		).toBeNull();
	},
};

export const LongTitle: Story = {
	args: {
		title:
			"Make the chat right panel easier to hide and show session status and resource usage",
	},
};
