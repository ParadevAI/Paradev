import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { expect, mocked, userEvent, within } from "storybook/test";
import { SwitchAccount } from "./SwitchAccount";

const meta = {
	title: "Auth/Switch account",
	component: SwitchAccount,
	args: {
		email: "maya@northwind.dev",
		redirect: null,
		connectorName: null,
	},
} satisfies Meta<typeof SwitchAccount>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedIn: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Use another account to continue" }),
		).toBeVisible();
		await expect(
			canvas.getByText(/You are signed in as maya@northwind.dev/),
		).toBeVisible();
	},
};

export const UnknownEmail: Story = {
	args: { email: null },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Your account is not a member of the organization this link is for.",
			),
		).toBeVisible();
	},
};

export const ForConnector: Story = {
	args: { connectorName: "Claude" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("heading", {
				name: "Use another account to connect Claude",
			}),
		).toBeVisible();
	},
};

export const SigningOut: Story = {
	beforeEach: () => {
		mocked(authClient.signOut).mockImplementation(() => new Promise(() => {}));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign in with another account" }),
		);
		await expect(
			await canvas.findByRole("button", { name: "Signing out…" }),
		).toBeDisabled();
	},
};

export const SignOutFailed: Story = {
	beforeEach: () => {
		mocked(authClient.signOut).mockRejectedValue(new Error("Network error"));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign in with another account" }),
		);
		await expect(
			await canvas.findByText("Could not sign out. Please try again."),
		).toBeVisible();
	},
};
