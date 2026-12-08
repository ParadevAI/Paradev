import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	IMAGE_HOST,
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../utils/messageRowStories";
import { AttachmentImage } from "./AttachmentImage";

const meta = {
	component: AttachmentImage,
	args: {
		owner: "item-1",
		path: ".paradev/attachments/checkout.png",
		type: "image/svg+xml",
	},
} satisfies Meta<typeof AttachmentImage>;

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
		await within(canvasElement).findByRole("button", {
			name: "Preview checkout.png",
		});
	},
};

/** No host to read from, such as a cloud chat while its box wakes: a file card. */
export const NoWorkspace: Story = {
	args: { name: "Checkout before.png" },
	decorators: [
		(Story) => (
			<MessageRowStoryHost>
				<Story />
			</MessageRowStoryHost>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByTitle("Checkout before.png"),
		).toBeVisible();
	},
};

/** No name given: the file name from the path. */
export const NoWorkspaceNoName: Story = {
	decorators: NoWorkspace.decorators,
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByTitle("checkout.png"),
		).toBeVisible();
	},
};
