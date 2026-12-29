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

export const StateMismatch: Story = {
	args: { callbackErrorParam: "state_mismatch" },
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		const alert = within(canvasElement).getByRole("alert");
		await expect(alert).toHaveTextContent(
			"Couldn’t sign in. Please try again in Safari or Chrome.",
		);
		await expect(alert).not.toHaveTextContent("state_mismatch");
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

export const NarrowLastUsed: Story = {
	...LastUsedGitHub,
	globals: { viewport: { value: "mobile1", isRotated: false } },
	decorators: [
		(Story) => (
			<div className="w-[272px]">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const badge = await canvas.findByText("Last used");
		const label = canvas.getByText("Sign in with GitHub");
		const range = document.createRange();
		const text = Array.from(label.childNodes).find(
			(node) => node.nodeType === Node.TEXT_NODE,
		);
		if (!text) throw new Error("Missing button label");
		range.selectNodeContents(text);
		await expect(range.getBoundingClientRect().right).toBeLessThanOrEqual(
			badge.getBoundingClientRect().left,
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
		const pending = await canvas.findByRole("button", {
			name: "Opening GitHub…",
		});
		await expect(pending).toHaveAttribute("aria-busy", "true");
		await expect(
			canvas.getByRole("button", { name: "Sign in with Google" }),
		).toBeDisabled();
	},
};

export const SignInFailed: Story = {
	beforeEach: () => {
		window.localStorage.removeItem("superset-last-auth-method");
		mocked(authClient.signIn.social).mockResolvedValue({
			data: null,
			error: { message: "OAuth state mismatch", status: 400 },
		} as never);
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const github = canvas.getByRole("button", { name: "Sign in with GitHub" });
		const top = github.getBoundingClientRect().top;
		await userEvent.click(github);
		await waitFor(() =>
			expect(canvas.getByRole("alert")).toHaveTextContent(
				"Failed to sign in. Please try again.",
			),
		);
		await expect(
			canvas
				.getByRole("button", { name: /Sign in with GitHub/ })
				.getBoundingClientRect().top,
		).toBe(top);
	},
};

export const DevOAuthContinuation: Story = {
	beforeEach: () => {
		mocked(authClient.signIn.email).mockResolvedValueOnce({
			data: { redirect: true, url: "#consent" },
			error: null,
		} as never);
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement }) => {
		const initialUrl = window.location.href;
		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: /Sign in as Local Admin/,
			}),
		);
		await expect(authClient.signIn.email).toHaveBeenCalledWith(
			expect.objectContaining({ callbackURL: "https://app.paradev.example" }),
		);
		await expect(window.location.href).toBe(initialUrl);
	},
};
