import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ConnectionControls } from "./ConnectionControls";

const meta = {
	title: "Integrations/Slack/Connection controls",
	component: ConnectionControls,
	args: { organizationId: "org_northwind", isConnected: false },
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ConnectionControls>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Connect Slack" }),
		).toBeVisible();
	},
};

export const Connected: Story = {
	args: { isConnected: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Disconnect" }),
		).toBeVisible();
	},
};

export const DisconnectDialog: Story = {
	args: { isConnected: true },
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Disconnect" }),
		);
		await waitFor(() =>
			expect(within(document.body).getByRole("alertdialog")).toBeVisible(),
		);
		await expect(
			within(document.body).getByText("Disconnect Slack?"),
		).toBeVisible();
	},
};
