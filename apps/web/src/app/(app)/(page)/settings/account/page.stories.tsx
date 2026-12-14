import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { expect, mocked, userEvent, waitFor, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import { PENDING, trpcError } from "@/lib/storybook/trpc-react";
import AccountSettingsPage from "./page";

const meta = {
	title: "Settings/Account/Account settings",
	component: AccountSettingsPage,
	decorators: [
		(Story) => (
			<div className="p-6">
				<Story />
			</div>
		),
	],
	parameters: webParameters({ pathname: "/settings/account" }),
} satisfies Meta<typeof AccountSettingsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const confirmDelete = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Delete account" }),
	);
	const dialog = await within(document.body).findByRole("alertdialog");
	await waitFor(() => expect(dialog).toBeVisible());
	return dialog;
};

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Maya Chen · maya@northwind.dev"),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Sign out" }),
		).toBeEnabled();
	},
};

export const SigningOut: Story = {
	beforeEach: () => {
		mocked(authClient.signOut).mockImplementation(() => new Promise(() => {}));
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Sign out" }));
		await expect(
			await canvas.findByRole("button", { name: "Signing out…" }),
		).toBeDisabled();
	},
};

export const DeleteDialog: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await confirmDelete(canvasElement);
		await expect(
			within(dialog).getByText(/All of your data will be permanently deleted/),
		).toBeVisible();
	},
};

export const Deleting: Story = {
	parameters: webParameters({ trpc: { "user.deleteAccount": PENDING } }),
	play: async ({ canvasElement }) => {
		const dialog = await confirmDelete(canvasElement);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Delete account" }),
		);
		await waitFor(() => expect(dialog).not.toBeInTheDocument());
		await expect(
			within(canvasElement).getByRole("button", { name: "Deleting…" }),
		).toBeDisabled();
	},
};

export const DeleteFailed: Story = {
	parameters: webParameters({
		trpc: {
			"user.deleteAccount": trpcError(
				"Transfer ownership of Northwind Labs before you delete your account.",
			),
		},
	}),
	play: async ({ canvasElement }) => {
		const dialog = await confirmDelete(canvasElement);
		await userEvent.click(
			within(dialog).getByRole("button", { name: "Delete account" }),
		);
		await expect(
			await within(canvasElement).findByText(
				"Transfer ownership of Northwind Labs before you delete your account.",
			),
		).toBeVisible();
	},
};
