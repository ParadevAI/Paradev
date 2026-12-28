import type { Meta, StoryObj } from "@storybook/react-vite";
import { authClient } from "@superset/auth/client";
import { COMPANY } from "@superset/shared/constants";
import { expect, userEvent, within } from "storybook/test";
import { AccountSuspended } from "./AccountSuspended";

const meta = {
	title: "Auth/Account suspended",
	component: AccountSuspended,
	args: { callbackURL: "https://app.paradev.example" },
} satisfies Meta<typeof AccountSuspended>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Browser: Story = {};

export const DesktopRetry: Story = {
	args: {
		callbackURL:
			"https://app.paradev.example/auth/desktop/success?desktop_state=example",
	},
	beforeEach: () => {
		return () => window.localStorage.removeItem("superset-last-auth-method");
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Your account has been suspended" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Contact support" }),
		).toHaveAttribute("href", COMPANY.MAIL_TO);
		await expect(
			canvas.queryByRole("button", { name: /Sign in with Google/ }),
		).toBeNull();
		await userEvent.click(
			canvas.getByRole("button", { name: "Sign in with another account" }),
		);
		await expect(
			canvas.getByRole("button", { name: /Sign in with Google/ }),
		).toBeEnabled();
		await expect(
			canvas.getByRole("button", { name: /Sign in with GitHub/ }),
		).toBeEnabled();
		await userEvent.click(
			canvas.getByRole("button", { name: /Sign in with GitHub/ }),
		);
		await expect(authClient.signIn.social).toHaveBeenCalledWith({
			provider: "github",
			callbackURL: args.callbackURL,
		});
	},
};

export const MobileBrowser: Story = {
	args: { callbackURL: "superset:///" },
	globals: { viewport: { value: "mobile1", isRotated: false } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("link", {
				name: "Sign in with another account",
			}),
		).toHaveAttribute("href", "superset://");
	},
};
