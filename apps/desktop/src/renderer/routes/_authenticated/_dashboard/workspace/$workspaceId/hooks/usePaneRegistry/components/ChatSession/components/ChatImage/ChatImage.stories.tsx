import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ChatLinkProvider } from "../../providers/ChatLinkProvider";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import { StoryWorkspaceTrpcProvider } from "../Transcript/fixtureProviders";
import { ChatImage } from "./ChatImage";

const openLink = fn(() => true);
const readImage = fn(() => null);

const meta = {
	component: ChatImage,
	args: {
		source: "file:///workspace/plans/local/large%20shot.png",
		alt: "Large screenshot",
	},
	decorators: [
		(Story) => (
			<StoryWorkspaceTrpcProvider
				answers={{ "filesystem.readChatImage": readImage }}
			>
				<ChatPaneActionsProvider
					workspaceId="cloud"
					worktreePath="/workspace"
					openLink={openLink}
				>
					<Story />
				</ChatPaneActionsProvider>
			</StoryWorkspaceTrpcProvider>
		),
	],
} satisfies Meta<typeof ChatImage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PreviewUnavailable: Story = {
	play: async ({ canvasElement }) => {
		const button = await within(canvasElement).findByRole("button", {
			name: "Open in tab",
		});
		await expect(readImage).toHaveBeenCalledWith({
			workspaceId: "cloud",
			source: "plans/local/large%20shot.png",
		});
		await userEvent.click(button);
		await expect(openLink).toHaveBeenCalledWith(
			"plans/local/large%20shot.png",
			expect.anything(),
			"pane",
		);
	},
};

export const InsideLink: Story = {
	decorators: [
		(Story) => (
			<a href="#details">
				<ChatLinkProvider>
					<Story />
				</ChatLinkProvider>
			</a>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(await canvas.findByText("Large screenshot")).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};

export const OutsideWorkspace: Story = {
	args: { source: "file:///workspace-other/shot.png", alt: "" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Image blocked")).toBeVisible();
		await expect(canvas.queryByRole("button")).toBeNull();
	},
};
