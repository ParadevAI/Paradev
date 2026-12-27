import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { expectContentInside } from "../../../../utils/messageRowStories";
import { LargeImageTile } from "./LargeImageTile";

const meta = {
	component: LargeImageTile,
	args: { filename: "checkout-full-page.png", onClick: fn() },
} satisfies Meta<typeof LargeImageTile>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens the preview from the keyboard. */
export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		within(canvasElement)
			.getByRole("button", { name: "Preview checkout-full-page.png" })
			.focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

/** A long name stays inside the tile, cut after two lines. */
export const LongFilename: Story = {
	args: {
		filename:
			"screenshot-of-the-checkout-page-after-the-address-form-refactor-2026-11-18-at-14.32.07-retina.png",
	},
	play: async ({ canvasElement }) => {
		expectContentInside(within(canvasElement).getByRole("button"));
	},
};

export const UnbrokenFilename: Story = {
	args: {
		filename:
			"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.png",
	},
	play: async ({ canvasElement }) => {
		expectContentInside(within(canvasElement).getByRole("button"));
	},
};
