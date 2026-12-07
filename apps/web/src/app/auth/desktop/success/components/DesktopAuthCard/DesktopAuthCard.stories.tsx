import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { DesktopAuthCard } from "./DesktopAuthCard";

const meta = {
	title: "Auth/Desktop/Auth card",
	component: DesktopAuthCard,
	args: {
		title: "Sign-in didn't finish",
		description: "Go back to Paradev and sign in again.",
	},
} satisfies Meta<typeof DesktopAuthCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignInFailed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("heading", { name: "Sign-in didn't finish" }),
		).toBeVisible();
		await expect(
			canvas.getByText("Go back to Paradev and sign in again."),
		).toBeVisible();
	},
};
