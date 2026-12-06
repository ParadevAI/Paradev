import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { OnboardingHelpLinks } from "./OnboardingHelpLinks";

const meta = {
	component: OnboardingHelpLinks,
} satisfies Meta<typeof OnboardingHelpLinks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const support = canvas.getByRole("button", { name: "Get support" });
		await expect(
			canvas.getByRole("button", { name: "Sign out" }),
		).toBeVisible();
		await userEvent.click(support);
		await expect(support).toBeEnabled();
	},
};
