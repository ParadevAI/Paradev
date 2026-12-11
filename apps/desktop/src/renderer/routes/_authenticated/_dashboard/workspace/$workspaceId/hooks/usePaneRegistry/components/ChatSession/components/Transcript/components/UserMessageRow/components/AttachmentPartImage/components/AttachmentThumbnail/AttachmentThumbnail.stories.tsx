import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import type { AttachmentPart } from "../../../../../../../../../../utils/sendAttachmentsToWorkspace";
import type { HostAttachmentRead } from "../../../../../../hooks/useAttachmentSource";
import {
	MessageRowStoryHost,
	SCREENSHOT_BASE64,
} from "../../../../../../utils/messageRowStories";
import { AttachmentThumbnail } from "./AttachmentThumbnail";

function part(overrides: Partial<AttachmentPart> = {}): AttachmentPart {
	return {
		type: "attachment",
		attachmentId: "att-receipt",
		name: "receipt.png",
		mimeType: "image/svg+xml",
		sizeBytes: 2048,
		...overrides,
	};
}

const readsImage: HostAttachmentRead = async () => ({
	mediaType: "image/svg+xml",
	data: SCREENSHOT_BASE64,
});

const meta: Meta<typeof AttachmentThumbnail> = {
	component: AttachmentThumbnail,
	args: { part: part(), hostRead: readsImage },
	decorators: [
		(Story) => (
			<MessageRowStoryHost>
				<Story />
			</MessageRowStoryHost>
		),
	],
};

export default meta;
type Story = StoryObj<typeof AttachmentThumbnail>;

export const Ready: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByAltText("receipt.png"),
		).toBeVisible();
	},
};

/** The host has not answered yet. */
export const Loading: Story = {
	args: { hostRead: () => new Promise(() => {}) },
};

/** No host to read from: a name card. */
export const NoHost: Story = {
	args: { hostRead: null },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByTitle("receipt.png")).toBeVisible();
	},
};

/** Not an image: a name card. */
export const NotAnImage: Story = {
	args: {
		part: part({ name: "order-export.csv", mimeType: "text/csv" }),
	},
};

/** Over the thumbnail cap: a name card, with no read. */
export const TooLarge: Story = {
	args: {
		part: part({ name: "scan-600dpi.png", sizeBytes: 80 * 1024 * 1024 }),
	},
};

/** Bytes that do not decode: a name card. */
export const Unrenderable: Story = {
	args: {
		hostRead: async () => ({
			mediaType: "image/png",
			data: "bm90IGFuIGltYWdl",
		}),
	},
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByTitle("receipt.png"),
		).toBeVisible();
	},
};

export const LongName: Story = {
	args: {
		hostRead: null,
		part: part({
			name: "photo-of-the-printed-receipt-from-the-store-on-the-eighteenth-of-november.png",
		}),
	},
};
