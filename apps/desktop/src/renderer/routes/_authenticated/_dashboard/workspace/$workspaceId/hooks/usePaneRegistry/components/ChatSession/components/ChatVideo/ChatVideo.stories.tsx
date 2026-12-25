import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ChatPaneActionsProvider } from "../../providers/ChatPaneActionsProvider";
import { StoryWorkspaceTrpcProvider } from "../Transcript/fixtureProviders";
import { ChatVideo } from "./ChatVideo";

const openLink = fn(() => true);
const meta = {
	component: ChatVideo,
	args: {
		workspaceId: "cloud",
		root: "/workspace",
		path: "plans/local/demo.mp4",
		source: "plans/local/demo.mp4",
		children: "▶ Watch the full demo",
	},
	decorators: [
		(Story) => (
			<ChatPaneActionsProvider openLink={openLink}>
				<div className="p-6">
					<Story />
				</div>
			</ChatPaneActionsProvider>
		),
	],
} satisfies Meta<typeof ChatVideo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: "Watch the full demo" }),
		).toHaveAttribute("aria-expanded", "false");
		await userEvent.click(canvas.getByRole("button", { name: "Open in tab" }));
		await expect(openLink).toHaveBeenCalledWith(
			"plans/local/demo.mp4",
			expect.anything(),
			"pane",
		);
	},
};

export const Loading: Story = {
	decorators: [
		(Story) => (
			<StoryWorkspaceTrpcProvider>
				<Story />
			</StoryWorkspaceTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Watch the full demo" }),
		);
		await expect(await canvas.findByRole("status")).toBeVisible();
	},
};

export const MissingFile: Story = {
	decorators: [
		(Story) => (
			<StoryWorkspaceTrpcProvider
				answers={{ "filesystem.getMetadata": () => null }}
			>
				<Story />
			</StoryWorkspaceTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: "Watch the full demo" }),
		);
		await expect(await canvas.findByRole("alert")).toHaveTextContent(
			"Failed to load file",
		);
	},
};

export const LinkedVideo: Story = {
	args: { link: <a href="#file">Watch the full demo</a> },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("link", { name: "Watch the full demo" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("button", { name: "Play demo.mp4" }),
		).toHaveAttribute("aria-expanded", "false");
	},
};
