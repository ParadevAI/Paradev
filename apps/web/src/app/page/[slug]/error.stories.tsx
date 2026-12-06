import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import PageViewerError from "./error";

const meta = {
	title: "Pages/Viewer error",
	component: PageViewerError,
	args: {
		error: new Error("Page content request failed (502)"),
		reset: fn(),
	},
} satisfies Meta<typeof PageViewerError>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("This page could not be loaded"),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
		await expect(args.reset).toHaveBeenCalledOnce();
	},
};
