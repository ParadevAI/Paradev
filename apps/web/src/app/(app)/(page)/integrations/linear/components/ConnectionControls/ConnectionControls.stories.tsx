import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ConnectionControls } from "./ConnectionControls";

const meta = {
	title: "Integrations/Linear/Connection controls",
	component: ConnectionControls,
	args: { organizationId: "org_northwind", isConnected: false },
	decorators: [
		(Story) => (
			<div className="max-w-xl p-6">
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
			within(canvasElement).getByRole("button", { name: "Connect Linear" }),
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

export const AuthorizationExpired: Story = {
	args: { isConnected: true, needsReconnect: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(
				"Linear authorization expired. Reconnect to resume syncing.",
			),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Reconnect Linear" }),
		).toBeVisible();
	},
};

export const SeveralAccountsConnected: Story = {
	args: { isConnected: true, needsReconnect: true, hasConflict: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText(/More than one Linear account is connected/),
		).toBeVisible();
		await expect(
			canvas.queryByRole("button", { name: "Reconnect Linear" }),
		).toBeNull();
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
			within(document.body).getByText("Disconnect Linear?"),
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
