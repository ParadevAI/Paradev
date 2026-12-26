import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ChatImageGalleryProvider } from "../../providers/ChatImageGalleryProvider";
import { galleryImageId } from "../../utils/galleryImages";
import {
	type HostAnswers,
	IMAGE_HOST,
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../utils/messageRowStories";
import { GalleryThumbnail } from "./GalleryThumbnail";

function withHost(
	answers: HostAnswers,
): Decorator<ComponentProps<typeof GalleryThumbnail>> {
	return (Story, { args }) => (
		<MessageRowStoryHost
			actions={{ workspaceId: STORY_WORKSPACE_ID }}
			answers={answers}
		>
			<ChatImageGalleryProvider images={[args.image]}>
				<Story />
			</ChatImageGalleryProvider>
		</MessageRowStoryHost>
	);
}

function pathImage(path: string, filename = path.split("/").pop() ?? path) {
	return {
		id: galleryImageId("item-1", path),
		path,
		mimeType: "image/svg+xml",
		filename,
	};
}

const meta = {
	component: GalleryThumbnail,
	args: { image: pathImage(".paradev/attachments/checkout.png") },
	decorators: [withHost(IMAGE_HOST)],
} satisfies Meta<typeof GalleryThumbnail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The thumbnail opens the gallery preview. */
export const Ready: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: "Preview checkout.png",
			}),
		);
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
	},
};

/** A file the user attached, read from the host's store, opens the same way. */
export const AttachedPart: Story = {
	args: {
		image: {
			id: "receipt",
			part: {
				type: "attachment",
				attachmentId: "att-receipt",
				name: "receipt.png",
				mimeType: "image/svg+xml",
				sizeBytes: 2048,
			},
			mimeType: "image/svg+xml",
			filename: "receipt.png",
		},
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: "Preview receipt.png",
			}),
		);
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() =>
			expect(within(dialog).getByAltText("receipt.png")).toBeVisible(),
		);
	},
};

/** The host has not answered yet. */
export const Loading: Story = { decorators: [withHost({})] };

/** Over the thumbnail cap: a tile that still opens the preview. */
export const TooLarge: Story = {
	args: { image: pathImage(".paradev/attachments/too-large-scan.png") },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("too-large-scan.png"),
		).toBeVisible();
	},
};

/** The file is gone: a file card with its name. */
export const ReadFails: Story = {
	args: {
		image: pathImage(".paradev/attachments/missing.png", "Design review.png"),
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByTitle("Design review.png"),
		).toBeVisible();
	},
};
