import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ConnectionControls } from "./ConnectionControls";

const meta = {
	title: "Integrations/Google/Connection controls",
	component: ConnectionControls,
	args: {
		organizationId: "org_northwind",
		isConnected: false,
		needsReconnect: false,
	},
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
			within(canvasElement).getByRole("button", { name: "Connect Google" }),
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

export const NeedsReconnect: Story = {
	args: { isConnected: true, needsReconnect: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Reconnect Google" }),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "Remove" })).toBeEnabled();
	},
};

export const Removing: Story = {
	args: { isConnected: true, needsReconnect: true },
	play: async ({ canvasElement }) => {
		const remove = within(canvasElement).getByRole("button", {
			name: "Remove",
		});
		await userEvent.click(remove);
		await waitFor(() => expect(remove).toBeDisabled());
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
			within(document.body).getByText("Disconnect Google?"),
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
