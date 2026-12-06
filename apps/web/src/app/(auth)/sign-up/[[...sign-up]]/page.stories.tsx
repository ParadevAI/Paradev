import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { expect, mocked, userEvent, within } from "storybook/test";
import SignUpPage from "./page";

const meta = {
	title: "Auth/Sign-up page",
	component: SignUpPage,
	decorators: [
		(Story) => (
			<div className="flex min-h-screen items-center justify-center p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof SignUpPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Create an account")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Sign up with GitHub" }),
		).toBeEnabled();
		await expect(canvas.getByRole("link", { name: "Sign in" })).toBeVisible();
	},
};

export const SigningUpWithGoogle: Story = {
	beforeEach: () => {
		mocked(authClient.signIn.social).mockImplementation(
			() => new Promise(() => {}),
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign up with Google" }),
		);
		await expect(await canvas.findByText("Loading...")).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Sign up with GitHub" }),
		).toBeDisabled();
	},
};

export const SignUpFailed: Story = {
	beforeEach: () => {
		mocked(authClient.signIn.social).mockResolvedValue({
			data: null,
			error: { message: "OAuth state mismatch", status: 400 },
		} as never);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign up with GitHub" }),
		);
		await expect(
			await canvas.findByText("Failed to sign up. Please try again."),
		).toBeVisible();
	},
};
