import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	DIAGRAM_BASE64,
	SCREENSHOT_BASE64,
} from "../../../../utils/messageRowStories";
import { PreviewableImage } from "./PreviewableImage";

const meta = {
	component: PreviewableImage,
	args: {
		src: `data:image/svg+xml;base64,${SCREENSHOT_BASE64}`,
		filename: "checkout.png",
		mimeType: "image/svg+xml",
		onClick: fn(),
		onError: fn(),
	},
} satisfies Meta<typeof PreviewableImage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ args, canvasElement }) => {
		within(canvasElement)
			.getByRole("button", { name: "Preview checkout.png" })
			.focus();
		await userEvent.keyboard("{Enter}");
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	},
};

export const WithAltText: Story = {
	args: {
		src: `data:image/svg+xml;base64,${DIAGRAM_BASE64}`,
		filename: "sequence.png",
		alt: "Sequence diagram of the checkout request",
	},
};

/** Bytes that do not decode report an error, so the caller can show a file card. */
export const Broken: Story = {
	args: { src: "data:image/png;base64,bm90IGFuIGltYWdl" },
	play: async ({ args }) => {
		await waitFor(() => expect(args.onError).toHaveBeenCalled());
	},
};
