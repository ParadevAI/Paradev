import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	IMAGE_HOST,
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../../../utils/messageRowStories";
import { AttachmentPartImage } from "./AttachmentPartImage";

const meta = {
	component: AttachmentPartImage,
	args: {
		owner: "message-1",
		part: {
			type: "attachment",
			attachmentId: "att-receipt",
			name: "receipt.png",
			mimeType: "image/svg+xml",
			sizeBytes: 2048,
		},
	},
} satisfies Meta<typeof AttachmentPartImage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InWorkspace: Story = {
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
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByAltText("receipt.png");
	},
};

/** No workspace host: a host-stored part shows as a name card. */
export const NoWorkspace: Story = {
	decorators: [
		(Story) => (
			<MessageRowStoryHost>
				<Story />
			</MessageRowStoryHost>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByTitle("receipt.png")).toBeVisible();
	},
};
