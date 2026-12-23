import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { webParameters } from "@/lib/storybook/story-context";
import PluginDeepLinkPage from "./page";

const meta = {
	title: "Plugins/Deep link page",
	component: PluginDeepLinkPage,
	parameters: webParameters({ params: { plugin: "linear" } }),
} satisfies Meta<typeof PluginDeepLinkPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Redirecting: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByText("Redirecting to desktop app..."),
		).toBeVisible();
		await expect(
			canvas.getByRole("link", { name: "Click here if not redirected" }),
		).toHaveAttribute(
			"href",
			expect.stringMatching(/^paradev:\/\/plugins\/linear/),
		);
	},
};
