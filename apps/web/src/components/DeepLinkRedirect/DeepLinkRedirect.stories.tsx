import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { DeepLinkRedirect } from "./DeepLinkRedirect";

const meta = {
	title: "Deep links/Redirect",
	component: DeepLinkRedirect,
	args: { path: "tasks/fix-flaky-checkout-test" },
} satisfies Meta<typeof DeepLinkRedirect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Redirecting: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Redirecting to desktop app..."),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Click here if not redirected" }),
		).toHaveAttribute("href", "paradev://tasks/fix-flaky-checkout-test");
	},
};

export const BrowserFallback: Story = {
	args: { browserHref: "/tasks/fix-flaky-checkout-test" },
	play: async ({ canvasElement }) => {
		await waitFor(
			() =>
				expect(
					within(canvasElement).getByRole("link", {
						name: "Continue in browser",
					}),
				).toBeVisible(),
			{ timeout: 3000 },
		);
	},
};
