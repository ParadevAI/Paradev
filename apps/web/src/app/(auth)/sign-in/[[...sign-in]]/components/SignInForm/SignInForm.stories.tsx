import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { expect, mocked, userEvent, waitFor, within } from "storybook/test";
import { SignInForm } from "./SignInForm";

const meta = {
	title: "Auth/Sign-in form",
	component: SignInForm,
	args: {
		redirect: null,
		callbackErrorParam: null,
		connectorName: null,
		sessionExpired: false,
	},
	decorators: [
		(Story) => (
			<div className="flex min-h-screen items-center justify-center p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SignInForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Welcome back")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Sign in with GitHub" }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: "Sign in with Google" }),
		).toBeEnabled();
	},
};

export const SessionExpired: Story = {
	args: { sessionExpired: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Your Paradev session in this browser has expired. Sign in again to continue.",
			),
		).toBeVisible();
	},
};

export const ForConnector: Story = {
	args: { connectorName: "Claude" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Sign in to connect Claude")).toBeVisible();
		await expect(
			canvas.getByText(
				"This browser is not signed in to Paradev. Sign in to continue to Claude.",
			),
		).toBeVisible();
	},
};

export const ForConnectorSessionExpired: Story = {
	args: { connectorName: "Claude", sessionExpired: true },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Your Paradev session in this browser has expired. Sign in again to continue to Claude.",
			),
		).toBeVisible();
	},
};

export const CallbackError: Story = {
	args: { callbackErrorParam: "access_denied" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				"Sign-in failed (access_denied). Please try again.",
			),
		).toBeVisible();
	},
};

export const AccountNotLinked: Story = {
	args: { callbackErrorParam: "account_not_linked" },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(
				/This email is already registered with another sign-in method/,
			),
		).toBeVisible();
	},
};

export const LastUsedGitHub: Story = {
	beforeEach: () => {
		window.localStorage.setItem("superset-last-auth-method", "github");
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const github = within(canvasElement).getByRole("button", {
			name: /Sign in with GitHub/,
		});
		await waitFor(() =>
			expect(within(github).getByText("Last used")).toBeVisible(),
		);
	},
};

export const SigningInWithGitHub: Story = {
	beforeEach: () => {
		window.localStorage.removeItem("superset-last-auth-method");
		mocked(authClient.signIn.social).mockImplementation(
			() => new Promise(() => {}),
		);
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign in with GitHub" }),
		);
		await expect(await canvas.findByText("Loading...")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Sign in with Google" }),
		).toBeDisabled();
	},
};
