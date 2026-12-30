import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ShipActionsMenu } from "./ShipActionsMenu";

const meta = {
	component: ShipActionsMenu,
	args: {
		canCommit: false,
		canPush: false,
		canCreatePr: true,
		hasCommitsAhead: true,
		isBusy: false,
		onOpenView: fn(),
		onPush: fn(),
		onNoCommitsAhead: fn(),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "More actions" }),
		);
		const item = await within(document.body).findByRole("menuitem", {
			name: "Create draft PR",
		});
		await waitFor(() => expect(item).toBeVisible());
	},
} satisfies Meta<typeof ShipActionsMenu>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CreatePr: Story = {};
export const CommitAndPush: Story = {
	args: { canCommit: true, canPush: true },
};
export const NoCommitsAhead: Story = { args: { hasCommitsAhead: false } };
