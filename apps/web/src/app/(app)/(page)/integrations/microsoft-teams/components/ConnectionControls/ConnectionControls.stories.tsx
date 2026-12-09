import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ConnectionControls } from "./ConnectionControls";

const meta = {
	title: "Integrations/Microsoft Teams/Connection controls",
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
			within(canvasElement).getByRole("button", {
				name: "Connect Microsoft Teams",
			}),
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
			within(document.body).getByText("Disconnect Microsoft Teams?"),
		).toBeVisible();
	},
};

export const Disconnecting: Story = {
	args: { isConnected: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
		const dialog = within(document.body);
		await waitFor(() => expect(dialog.getByRole("alertdialog")).toBeVisible());
		await userEvent.click(
			within(dialog.getByRole("alertdialog")).getByRole("button", {
				name: "Disconnect",
			}),
		);
		await waitFor(() =>
			expect(
				canvas.getByRole("button", { name: "Disconnecting..." }),
			).toBeDisabled(),
		);
	},
};
