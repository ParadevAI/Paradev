import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";
import { DesktopRedirect } from "./DesktopRedirect";

const meta = {
	title: "Auth/Desktop/Redirect",
	component: DesktopRedirect,
	args: {
		url: "paradev://auth/callback?token=story-token&expiresAt=2026-12-18T15%3A30%3A00.000Z&state=desktop-state-7f3a",
	},
} satisfies Meta<typeof DesktopRedirect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Opening: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "You're signed in" }),
		).toBeVisible();
		await waitFor(() =>
			expect(canvas.getByText("Opening Paradev…")).toBeVisible(),
		);
		await expect(
			canvas.getByRole("link", { name: "Open Paradev" }),
		).toBeVisible();
	},
};

export const Opened: Story = {
	play: async ({ canvasElement }) => {
		window.dispatchEvent(new Event("blur"));
		const status = await within(canvasElement).findByText(
			"You can close this tab.",
		);
		await waitFor(() => expect(status).toBeVisible());
	},
};

export const NotOpened: Story = {
	beforeEach: () => {
		spyOn(document, "hasFocus").mockReturnValue(true);
	},
	play: async ({ canvasElement }) => {
		await waitFor(
			() =>
				expect(
					within(canvasElement).getByText("Didn't open? Use the link below."),
				).toBeVisible(),
			{ timeout: 4000 },
		);
	},
};
