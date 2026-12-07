import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import {
	type HostAnswers,
	IMAGE_HOST,
	MessageRowStoryHost,
	STORY_WORKSPACE_ID,
} from "../../../../utils/messageRowStories";
import { HostAttachmentImage } from "./HostAttachmentImage";

function withHost(answers: HostAnswers) {
	return (Story: () => React.JSX.Element) => (
		<MessageRowStoryHost
			actions={{ workspaceId: STORY_WORKSPACE_ID }}
			answers={answers}
		>
			<Story />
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

export const Ready: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByRole("button", {
				name: "Preview checkout.png",
			}),
		).toBeVisible();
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
