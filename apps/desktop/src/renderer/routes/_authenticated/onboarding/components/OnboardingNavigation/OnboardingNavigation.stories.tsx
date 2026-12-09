import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@superset/ui/button";
import { expect, fn, userEvent, within } from "storybook/test";
import { OnboardingNavigation } from "./OnboardingNavigation";

const meta = {
	component: OnboardingNavigation,
	decorators: [
		(Story) => (
			<div className="w-[680px]">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OnboardingNavigation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BackAndContinue: Story = {
	args: { onBack: fn(), onContinue: fn() },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Back" }));
		await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
		await expect(args.onBack).toHaveBeenCalledOnce();
		await expect(args.onContinue).toHaveBeenCalledOnce();
	},
};

export const FirstStep: Story = {
	args: { onBack: null, onContinue: fn() },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.queryByRole("button", { name: "Back" })).toBeNull();
		await expect(
			canvas.getByRole("button", { name: "Continue" }),
		).toBeVisible();
	},
};

export const LastStep: Story = {
	args: { onBack: fn(), onContinue: null },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("button", { name: "Back" })).toBeVisible();
		await expect(canvas.queryByRole("button", { name: "Continue" })).toBeNull();
	},
};

/** A step can replace Continue with its own button, as the setup step does. */
export const CustomContinueButton: Story = {
	args: {
		onBack: fn(),
		onContinue: fn(),
		continueButton: (
			<Button size="sm" variant="secondary">
				Skip for now
			</Button>
		),
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Skip for now" }),
		).toBeVisible();
		await expect(canvas.queryByRole("button", { name: "Continue" })).toBeNull();
	},
};
