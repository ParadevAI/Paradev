import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ChatImageGalleryProvider } from "../../../../providers/ChatImageGalleryProvider";
import { galleryImageId } from "../../../../utils/galleryImages";
import {
	type HostAnswers,
	IMAGE_HOST,
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../../../utils/messageRowStories";
import { HostAttachmentImage } from "./HostAttachmentImage";

function withHost(
	answers: HostAnswers,
): Decorator<ComponentProps<typeof HostAttachmentImage>> {
	return (Story, { args }) => (
		<MessageRowStoryHost
			actions={{ workspaceId: STORY_WORKSPACE_ID }}
			answers={answers}
		>
			<ChatImageGalleryProvider
				images={[
					{
						id: galleryImageId(args.owner, args.path),
						path: args.path,
						mimeType: args.type,
						filename: args.path.split("/").pop() ?? args.path,
					},
				]}
			>
				<Story />
			</ChatImageGalleryProvider>
		</MessageRowStoryHost>
	);
}

const meta = {
	component: HostAttachmentImage,
	args: {
		owner: "item-1",
		path: ".paradev/attachments/checkout.png",
		type: "image/svg+xml",
	},
	decorators: [withHost(IMAGE_HOST)],
} satisfies Meta<typeof HostAttachmentImage>;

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

/** The host has not answered yet. */
export const Loading: Story = { decorators: [withHost({})] };

/** Over the thumbnail cap: a tile that still opens the preview. */
export const TooLarge: Story = {
	args: { path: ".paradev/attachments/too-large-scan.png" },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("too-large-scan.png"),
		).toBeVisible();
	},
};

/** The file is gone: a file card with its name. */
export const ReadFails: Story = {
	args: { path: ".paradev/attachments/missing.png", name: "Design review.png" },
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByTitle("Design review.png"),
		).toBeVisible();
	},
};
