import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	IMAGE_HOST,
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../../../../../utils/messageRowStories";
import { HostAttachmentPartImage } from "./HostAttachmentPartImage";

const meta = {
	component: HostAttachmentPartImage,
	args: {
		part: {
			type: "attachment",
			attachmentId: "att-receipt",
			name: "receipt.png",
			mimeType: "image/svg+xml",
			sizeBytes: 2048,
		},
	},
	decorators: [
		(Story) => (
			<MessageRowStoryHost
				actions={{ workspaceId: STORY_WORKSPACE_ID }}
				answers={IMAGE_HOST}
			>
				<Story />
			</MessageRowStoryHost>
		),
	],
} satisfies Meta<typeof HostAttachmentPartImage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Reads the bytes from the workspace host. */
export const ReadFromHost: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByAltText("receipt.png"),
		).toBeVisible();
	},
};
